import { create } from 'zustand';
import { AppState, AppStateStatus } from 'react-native';
import { io, Socket } from 'socket.io-client';
import {
  CHAT_MAX_LEN,
  DASH_CHAT_VISIT,
  DASH_SELF_WHO,
  PARTNER_ID,
  PET_SERVER_URL,
  SELF_ID,
} from './config';
import { DELAYED_AFTER_MS, HOLD_MAX_MS, dueItems, useOutboxStore, wirePayload } from './outbox';
import { ByeReason, LinkState, PING_INTERVAL_MS, classifyPartner } from './presence';
import { ChatEntry, useHistoryStore } from './history';

// ── 데스크톱 펫 릴레이 연결 ──────────────────────────────────────────────────
// 폰은 ohs 의 곰(JH)으로 붙는다. 데스크톱 펫과 똑같이
//   • 5초마다 presence-ping(ack 지원 표시) → jin 펫이 폰도 '받을 수 있는 상대' 로 본다
//   • jin 의 chat-message 는 매번 chat-ack, id 로 중복 거름, 늦게 온 건 기록에 원래 시각으로
//   • 내 메시지는 outbox 에 남겨 두고 ack 올 때까지 10초 간격으로 다시 보낸다
// 같은 JH 인 데스크톱 ohs 펫이 보낸 채팅도 지나가므로 기록에 'PC' 로 함께 남긴다.

export type SocketStatus = 'idle' | 'connecting' | 'connected' | 'disconnected';
export type TouchKind = 'pet' | 'kiss' | 'cheek' | 'hearts' | 'slap';

const FLUSH_EVERY_MS = 2_000;
const IMAGE_MAX_CHARS = 1_500_000;

interface WireMsg {
  key: 'broadcast';
  who: string;
  eventType: string;
  // 상대가 보낸 JSON 그대로 — 쓰는 곳마다 형태를 확인한다
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
}

export interface IncomingChat {
  entry: ChatEntry;
  late: boolean;
}
type ChatListener = (c: IncomingChat) => void;
const chatListeners = new Set<ChatListener>();

/** jin 이 보낸 채팅 (펫 말풍선용) */
export function onPartnerChat(fn: ChatListener) {
  chatListeners.add(fn);
  return () => {
    chatListeners.delete(fn);
  };
}

interface PetLinkState {
  status: SocketStatus;
  connectedAt: number | null;
  partnerLastSeen: number | null;
  partnerBye: { reason: ByeReason; at: number } | null;
  partnerWeak: boolean;
  /** jin 펫이 chat-ack 를 이해한다 (presence-ping 의 ack:true) */
  partnerAckCapable: boolean;
  /** jin 이 키보드를 치는 중(작업) / 쉬는 중 */
  partnerWorking: boolean | null;
  partnerAway: boolean;

  /** jin 펫 에너지 0..100 / 애정도 0..200 (jin 이 broadcast) — 모르면 null */
  partnerBattery: number | null;
  partnerLove: number | null;
  /** 내 펫(데스크톱 ohs) 값 — PC 펫이 broadcast, 폰은 바꿀 수 없다 */
  selfBattery: number | null;
  selfLove: number | null;
  /** jin 애정도가 한 번 오름(+1..5) — 무대의 '+5💖' 신호 */
  partnerLoveGain: number;
  selfLoveGain: number;
  /** jin 이 내 곰을 만짐 */
  touchedMe: { kind: TouchKind; key: number } | null;
  /** jin 이 자기 펫을 눌러 인사함 */
  partnerPress: number;
  /** jin 펫이 0 → 다시 살아남 */
  partnerRevived: number;

  start: () => void;
  stop: () => void;
  /** 채팅을 outbox 에 넣는다. hold 면 deliver() 전까지 자동 전송을 미룬다 */
  sendChat: (text: string, hold?: boolean) => string | null;
  /** 붙잡아 둔 메시지를 지금 보낸다 (펫이 도착함) */
  deliver: (ids: string[]) => void;
  sendTouch: (kind: TouchKind) => void;
  /** 내 곰을 눌러 인사 — jin 화면의 곰도 똑같이 꾹 눌린다 (에너지는 PC 펫 소관) */
  pressSelf: () => void;
  /** 쓰러진(에너지 0) jin 펫 살리기 — jin 쪽에서 에너지 50 으로 */
  revivePartner: () => boolean;
  partnerState: (now?: number) => LinkState;
}

let socket: Socket | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;
let flushTimer: ReturnType<typeof setInterval> | null = null;
let appStateSub: { remove: () => void } | null = null;
let pingSeq = 0;

function emit(eventType: string, data: unknown): boolean {
  if (!socket?.connected) return false;
  const payload: WireMsg = { key: 'broadcast', who: SELF_ID, eventType, data };
  socket.emit('message', payload);
  return true;
}

function normalize(raw: unknown): WireMsg | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let v: any = raw;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (!v || typeof v !== 'object') return null;
  if (typeof v.who !== 'string' || typeof v.eventType !== 'string') return null;
  if (v.key != null && v.key !== 'broadcast') return null;
  return { key: 'broadcast', who: v.who, eventType: v.eventType, data: v.data ?? {} };
}

function cleanImage(v: unknown): string | undefined {
  return typeof v === 'string' && v.startsWith('data:image/') && v.length <= IMAGE_MAX_CHARS
    ? v
    : undefined;
}

function clampNum(v: unknown, max: number): number | null {
  const n = Number(v);
  if (v == null || !Number.isFinite(n)) return null;
  return Math.max(0, Math.min(max, Math.round(n)));
}

const TOUCH_KINDS: TouchKind[] = ['pet', 'kiss', 'cheek', 'hearts', 'slap'];
function isTouchKind(v: unknown): v is TouchKind {
  return typeof v === 'string' && (TOUCH_KINDS as string[]).includes(v);
}

function newId(): string {
  return `${SELF_ID}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export const usePetLink = create<PetLinkState>((set, get) => {
  const flush = () => {
    if (!socket?.connected) return;
    const st = get().partnerState();
    if (st !== 'online' && st !== 'weak') return;
    // 아직 ack 를 모르는 상대에게는 재전송을 쏟아붓지 않는다
    if (!get().partnerAckCapable) return;
    const now = Date.now();
    const due = dueItems(useOutboxStore.getState().items, now);
    if (due.length === 0) return;
    for (const item of due) emit('chat-message', wirePayload(item, now));
    useOutboxStore.getState().markSent(
      due.map(i => i.id),
      now,
    );
  };

  const ping = () =>
    emit('presence-ping', { seq: pingSeq++, ts: Date.now(), weak: false, ack: true });

  const onPartnerMessage = (msg: WireMsg) => {
    const at = Date.now();
    if (msg.eventType === 'presence-bye') {
      const r = msg.data?.reason;
      const reason: ByeReason = r === 'suspend' || r === 'update' ? r : 'quit';
      set({ partnerBye: { reason, at } });
      return;
    }
    const wasOffline = (() => {
      const s = get().partnerState(at);
      return s === 'offline' || s === 'unknown';
    })();
    set(s => ({
      partnerLastSeen: at,
      partnerBye: s.partnerBye && s.partnerBye.at < at ? null : s.partnerBye,
    }));

    switch (msg.eventType) {
      case 'presence-ping':
        set({ partnerWeak: !!msg.data?.weak, partnerAckCapable: msg.data?.ack === true });
        emit('presence-pong', { seq: msg.data?.seq ?? 0, ts: msg.data?.ts ?? at });
        if (wasOffline) flush();
        return;
      case 'chat-ack': {
        const ids = Array.isArray(msg.data?.ids)
          ? msg.data.ids.filter((x: unknown) => typeof x === 'string')
          : [];
        if (ids.length) useOutboxStore.getState().ack(ids);
        return;
      }
      case 'typing-event':
      case 'activity': {
        const d = msg.data || {};
        const typing = typeof d.typing === 'boolean' ? d.typing : d.status === 'working';
        set({ partnerWorking: typing });
        return;
      }
      case 'battery-event': {
        const v = clampNum(msg.data?.battery, 100);
        if (v == null) return;
        const prev = get().partnerBattery;
        set({
          partnerBattery: v,
          partnerRevived: prev === 0 && v > 0 ? get().partnerRevived + 1 : get().partnerRevived,
        });
        return;
      }
      case 'love-event': {
        const v = clampNum(msg.data?.love, 200);
        if (v == null) return;
        const prev = get().partnerLove;
        const d = prev == null ? 0 : v - prev;
        set({
          partnerLove: v,
          partnerLoveGain: d > 0 && d <= 5 ? get().partnerLoveGain + 1 : get().partnerLoveGain,
        });
        return;
      }
      case 'touch-event':
      case 'slap-event': {
        const kind: unknown = msg.eventType === 'slap-event' ? 'slap' : msg.data?.kind;
        if (!isTouchKind(kind)) return;
        set({ touchedMe: { kind, key: Date.now() } });
        return;
      }
      case 'press-event':
        set({ partnerPress: get().partnerPress + 1 });
        return;
      case 'away-event':
        set({ partnerAway: !!msg.data?.away });
        return;
      case 'chat-message':
        receivePartnerChat(msg, at);
        return;
    }
  };

  const receivePartnerChat = (msg: WireMsg, at: number) => {
    const id = msg.data?.id;
    if (typeof id !== 'string') return;
    // 중복이어도 항상 응답 — 지난번 ack 가 유실됐을 수 있다
    emit('chat-ack', { ids: [id] });
    if (!useOutboxStore.getState().noteReceived(id)) return;
    const text = String(msg.data.text ?? '').slice(0, CHAT_MAX_LEN);
    const imageUrl = cleanImage(msg.data.imageUrl);
    if (!text && !imageUrl) return;
    const delayMs = Math.max(0, Number(msg.data.delayMs) || 0);
    const late = delayMs > DELAYED_AFTER_MS;
    const entry: ChatEntry = {
      id,
      who: PARTNER_ID,
      text,
      imageUrl,
      timestamp: late ? at - delayMs : at,
      late: late || undefined,
    };
    useHistoryStore.getState().add([entry]);
    chatListeners.forEach(fn => fn({ entry, late }));
  };

  // 데스크톱 ohs 펫(같은 JH)이 보낸 채팅 — 기록만 함께 남긴다
  const onSelfTwinMessage = (msg: WireMsg) => {
    if (msg.eventType === 'battery-event') {
      const v = clampNum(msg.data?.battery, 100);
      if (v != null) set({ selfBattery: v });
      return;
    }
    if (msg.eventType === 'love-event') {
      const v = clampNum(msg.data?.love, 200);
      if (v == null) return;
      const prev = get().selfLove;
      const d = prev == null ? 0 : v - prev;
      set({
        selfLove: v,
        selfLoveGain: d > 0 && d <= 5 ? get().selfLoveGain + 1 : get().selfLoveGain,
      });
      return;
    }
    if (msg.eventType !== 'chat-message') return;
    const id = msg.data?.id;
    if (typeof id !== 'string') return;
    if (useOutboxStore.getState().items.some(i => i.id === id)) return; // 내 에코
    if (useHistoryStore.getState().has(id)) return;
    const text = String(msg.data.text ?? '').slice(0, CHAT_MAX_LEN);
    const imageUrl = cleanImage(msg.data.imageUrl);
    if (!text && !imageUrl) return;
    const delayMs = Math.max(0, Number(msg.data.delayMs) || 0);
    useHistoryStore
      .getState()
      .add([{ id, who: SELF_ID, text, imageUrl, timestamp: Date.now() - delayMs, fromPc: true }]);
  };

  const onAppState = (s: AppStateStatus) => {
    if (s !== 'active' || !socket) return;
    if (!socket.connected) socket.connect();
    else {
      ping();
      flush();
    }
  };

  return {
    status: 'idle',
    connectedAt: null,
    partnerLastSeen: null,
    partnerBye: null,
    partnerWeak: false,
    partnerAckCapable: false,
    partnerWorking: null,
    partnerAway: false,
    partnerBattery: null,
    partnerLove: null,
    selfBattery: null,
    selfLove: null,
    partnerLoveGain: 0,
    selfLoveGain: 0,
    touchedMe: null,
    partnerPress: 0,
    partnerRevived: 0,

    start: () => {
      if (socket) return;
      useOutboxStore.getState().load();
      useHistoryStore.getState().load();
      set({ status: 'connecting' });
      const s = io(PET_SERVER_URL, {
        transports: ['websocket'],
        reconnection: true,
        reconnectionDelay: 1500,
        reconnectionDelayMax: 10_000,
      });
      socket = s;

      s.on('connect', () => {
        set({ status: 'connected', connectedAt: Date.now() });
        // 바로 알려 상대가 하트비트 한 번을 기다리지 않게
        ping();
        // jin 펫에 에너지 · 애정도를 바로 알려 달라고 (데스크톱 펫끼리 쓰는 요청)
        emit('sync-request', { ts: Date.now() });
      });
      const down = () => set({ status: 'disconnected', connectedAt: null });
      s.on('disconnect', down);
      s.on('connect_error', down);

      s.on('message', (raw: unknown) => {
        const msg = normalize(raw);
        if (!msg) return;
        if (msg.who === PARTNER_ID) onPartnerMessage(msg);
        else if (msg.who === SELF_ID) onSelfTwinMessage(msg);
      });

      pingTimer = setInterval(ping, PING_INTERVAL_MS);
      flushTimer = setInterval(flush, FLUSH_EVERY_MS);
      appStateSub = AppState.addEventListener('change', onAppState);
    },

    stop: () => {
      if (pingTimer) clearInterval(pingTimer);
      if (flushTimer) clearInterval(flushTimer);
      pingTimer = flushTimer = null;
      appStateSub?.remove();
      appStateSub = null;
      socket?.off();
      socket?.disconnect();
      socket = null;
      set({ status: 'idle', connectedAt: null });
    },

    sendChat: (rawText, hold = false) => {
      const text = rawText.trim().slice(0, CHAT_MAX_LEN);
      if (!text) return null;
      const id = newId();
      const now = Date.now();
      useOutboxStore.getState().enqueue({
        id,
        text,
        createdAt: now,
        holdUntil: hold ? now + HOLD_MAX_MS : undefined,
      });
      useHistoryStore.getState().add([{ id, who: SELF_ID, text, timestamp: now }]);
      if (!hold) get().deliver([id]);
      return id;
    },

    deliver: ids => {
      const outbox = useOutboxStore.getState();
      const items = outbox.items.filter(i => ids.includes(i.id));
      if (items.length === 0) return;
      const now = Date.now();
      // 연결돼 있으면 상대 상태와 무관하게 한 번은 바로 보낸다 (데스크톱 펫과 동일)
      if (socket?.connected) {
        for (const item of items) emit('chat-message', wirePayload(item, now));
        // jin 대시보드에도 — ohs 후드 캐릭터가 놀러가서 이 말을 읽어 준다 (처음 전할 때 한 번만)
        for (const item of items) {
          socket.emit('message', {
            key: 'broadcast',
            who: DASH_SELF_WHO,
            eventType: DASH_CHAT_VISIT,
            data: { id: item.id, text: item.text, ts: item.createdAt },
          });
        }
        outbox.markSent(
          items.map(i => i.id),
          now,
        );
      } else {
        outbox.release(items.map(i => i.id));
      }
    },

    pressSelf: () => {
      emit('press-event', { ts: Date.now() });
    },

    revivePartner: () => {
      if (get().partnerBattery !== 0) return false;
      return emit('revive-event', { ts: Date.now() });
    },

    sendTouch: kind => {
      if (kind === 'slap') emit('slap-event', { ts: Date.now() });
      else emit('touch-event', { kind, ts: Date.now() });
    },

    partnerState: (now = Date.now()) => {
      const s = get();
      return classifyPartner({
        now,
        connectedAt: s.connectedAt,
        lastSeen: s.partnerLastSeen,
        bye: s.partnerBye,
        reportedWeak: s.partnerWeak,
      }).state;
    },
  };
});

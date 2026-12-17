import { create } from 'zustand';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { io, Socket } from 'socket.io-client';
import { MediaLogEntry, NowPlaying, useMediaStore } from './useMediaStore';
import {
  MediaInsight,
  PersonInput,
  generateMediaInsight,
  hasClaudeKey,
  insightSignature,
} from '@/api/mediaInsightApi';
import { onInsightUsage } from '@/api/mediaInsightUsage';
import { useCrossLinkStore } from './useCrossLinkStore';

// ── Identity ──────────────────────────────────────────────────────────────────

const SOCKET_URL = 'https://socket.jihun.site';
export const MY_WHO = 'kj';
export const PARTNER_WHO = 'ohs';
// 화면·분석에 쓰는 닉네임 (소켓 식별자 ohs/kj 는 기존 캔버스와 호환되게 유지)
export const NAMES: Record<string, string> = { ohs: 'ohs', kj: 'jin' };

// ── Timing ────────────────────────────────────────────────────────────────────

/** 지금 보는 콘텐츠 상태를 서로 주고받는 주기 */
export const LIVE_SYNC_MS = 30_000;
/** Claude 성향 분석 주기 */
export const INSIGHT_EVERY_MS = 15 * 60_000;
/** 이 시간 넘게 신호가 없으면 상대 라이브 상태를 끊긴 것으로 본다 (하트비트 2회 + 여유) */
const PARTNER_STALE_MS = 75_000;
const LOG_SYNC_EVERY = 10; // 하트비트 10회(5분)마다 기록도 함께 동기화
/** 재생 중인 미디어가 바뀐 뒤 이 시간 동안 그대로면 그 미디어로 다시 분석한다 */
export const MEDIA_SETTLE_MS = 15_000;
/** 새 분석이 끝내 오지 않으면 '분석 중' 표시를 거두는 시간 (키가 없는 쪽 · 실패 대비) */
const PENDING_MAX_MS = 90_000;

const PARTNER_KEY = 'link.partner.v1';
const INSIGHT_KEY = 'link.insight.v1';

// ── Types ─────────────────────────────────────────────────────────────────────

type EventType = 'live' | 'wait' | 'media' | 'mediaLog' | 'insight' | 'syncRequest';

interface BroadcastMsg {
  who: string;
  eventType: EventType | string;
  data?: unknown;
}

export interface PartnerState {
  presence: 'live' | 'wait' | 'unknown';
  now: NowPlaying | null;
  log: MediaLogEntry[];
  /** 마지막으로 상대 신호를 받은 시각 (ISO) */
  seenAt: string | null;
}

interface LinkState {
  connected: boolean;
  partner: PartnerState;
  insight: MediaInsight | null;
  analyzing: boolean;
  error: string | null;
  /** 다음 자동 분석 예정 시각 (ms) */
  nextInsightAt: number | null;
  /** 재생 미디어가 바뀌어 새 분석을 기다리는 사람 → 바뀐 시각 (ms) */
  pending: Record<string, number>;

  init: () => void;
  analyze: (force?: boolean) => Promise<void>;
}

// ── Internals ─────────────────────────────────────────────────────────────────

let socket: Socket | null = null;
let started = false;

function emit(eventType: EventType, data: unknown = null) {
  socket?.emit('message', { key: 'broadcast', who: MY_WHO, eventType, data });
}

// ── 다른 기능이 같은 링크로 주고받는 이벤트 (펫 장난 등) ─────────────────────
type ExtraListener = (eventType: string, data: unknown) => void;
const extraListeners = new Set<ExtraListener>();

/** 상대에게 임의 이벤트를 보낸다 — 연결돼 있지 않으면 false */
export function emitLink(eventType: string, data: unknown = null): boolean {
  if (!socket?.connected) return false;
  socket.emit('message', { key: 'broadcast', who: MY_WHO, eventType, data });
  return true;
}

/** 상대가 보낸 이벤트 중 라이브 링크가 다루지 않는 것을 받는다 */
export function onLinkEvent(fn: ExtraListener) {
  extraListeners.add(fn);
  return () => {
    extraListeners.delete(fn);
  };
}

function nowKey(n: NowPlaying | null) {
  return n ? `${n.serviceId}|${n.title}|${n.playing ? 1 : 0}` : '-';
}

/** 분석 대상이 바뀌었는지 보는 키 — 재생/일시정지 전환은 같은 미디어로 본다 */
function mediaKey(n: NowPlaying | null) {
  return n?.title ? `${n.serviceId}|${n.title}` : '-';
}

export function isPartnerStale(p: PartnerState, nowMs = Date.now()): boolean {
  return !p.seenAt || nowMs - new Date(p.seenAt).getTime() > PARTNER_STALE_MS;
}

// ── Store ─────────────────────────────────────────────────────────────────────

export const useLinkStore = create<LinkState>((set, get) => {
  const savePartner = (p: PartnerState) =>
    AsyncStorage.setItem(PARTNER_KEY, JSON.stringify({ log: p.log })).catch(() => {});

  const touchPartner = (patch: Partial<PartnerState>) => {
    const partner = { ...get().partner, ...patch, seenAt: new Date().toISOString() };
    set({ partner });
    return partner;
  };

  // 미디어가 바뀐 시각보다 나중에 시작된 분석이 오면 그 사람의 '분석 중' 을 거둔다
  const settlePending = (beforeMs: number) => {
    const left = Object.fromEntries(
      Object.entries(get().pending).filter(([, at]) => at > beforeMs),
    );
    set({ pending: left });
  };

  const adoptInsight = (ins: MediaInsight) => {
    const cur = get().insight;
    if (cur && cur.generatedAt >= ins.generatedAt) return;
    set({ insight: ins, nextInsightAt: Date.now() + INSIGHT_EVERY_MS });
    // 크로스 매치가 새로 써졌으면 두 펫이 라이브 링크에서 만나 함께 작성하는 연출
    if (ins.together && ins.together !== cur?.together) {
      useCrossLinkStore.getState().start(ins.together);
    }
    settlePending(new Date(ins.startedAt ?? ins.generatedAt).getTime());
    AsyncStorage.setItem(INSIGHT_KEY, JSON.stringify(ins)).catch(() => {});
  };

  // ── 재생 미디어 변경 → '분석 중' → 15초 유지되면 재분석 ──
  const lastMedia: Record<string, string | undefined> = {};
  let settleTimer: ReturnType<typeof setTimeout> | null = null;
  const expireTimers: Record<string, ReturnType<typeof setTimeout>> = {};

  const scheduleSettle = () => {
    if (settleTimer) clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      settleTimer = null;
      if (Object.keys(get().pending).length === 0) return;
      // 다른 분석이 돌고 있으면 끝난 뒤 다시 시도
      if (get().analyzing) return scheduleSettle();
      get().analyze(true);
    }, MEDIA_SETTLE_MS);
  };

  const onMediaChange = (who: string, now: NowPlaying | null) => {
    const key = mediaKey(now);
    const prev = lastMedia[who];
    lastMedia[who] = key;
    // 처음 받은 값은 기준점으로만 쓴다
    if (prev === undefined || prev === key) return;
    const at = Date.now();
    set({ pending: { ...get().pending, [who]: at } });
    clearTimeout(expireTimers[who]);
    expireTimers[who] = setTimeout(() => {
      if (get().pending[who] === at) {
        const rest = { ...get().pending };
        delete rest[who];
        set({ pending: rest });
      }
    }, PENDING_MAX_MS);
    scheduleSettle();
  };

  const sendSnapshot = (withLog: boolean) => {
    emit(AppState.currentState === 'active' ? 'live' : 'wait');
    emit('media', useMediaStore.getState().now);
    if (withLog) emit('mediaLog', useMediaStore.getState().log.slice(0, 60));
  };

  const people = (): PersonInput[] => {
    const me = useMediaStore.getState();
    const p = get().partner;
    return [
      { who: MY_WHO, name: NAMES[MY_WHO], now: me.now, log: me.log },
      {
        who: PARTNER_WHO,
        name: NAMES[PARTNER_WHO],
        now: isPartnerStale(p) ? null : p.now,
        log: p.log,
      },
    ];
  };

  return {
    connected: false,
    partner: { presence: 'unknown', now: null, log: [], seenAt: null },
    insight: null,
    analyzing: false,
    error: null,
    nextInsightAt: null,
    pending: {},

    init: () => {
      if (started) return;
      started = true;

      // 캐시 복원 (상대 기록 · 마지막 분석)
      Promise.all([AsyncStorage.getItem(PARTNER_KEY), AsyncStorage.getItem(INSIGHT_KEY)])
        .then(([p, ins]) => {
          if (p) set({ partner: { ...get().partner, log: JSON.parse(p).log ?? [] } });
          if (ins) set({ insight: JSON.parse(ins) as MediaInsight });
        })
        .catch(() => {})
        .finally(() => {
          // 마지막 분석이 15분보다 오래됐으면 곧 한 번 돌린다
          const last = get().insight?.generatedAt;
          const due = last ? new Date(last).getTime() + INSIGHT_EVERY_MS : Date.now() + 20_000;
          set({ nextInsightAt: Math.max(due, Date.now() + 20_000) });
        });

      socket = io(SOCKET_URL, {
        transports: ['websocket'],
        reconnection: true,
        reconnectionDelay: 2000,
      });

      socket.on('connect', () => {
        set({ connected: true });
        sendSnapshot(true);
        emit('syncRequest');
      });
      socket.on('disconnect', () => set({ connected: false }));

      socket.on('message', (raw: { key: string } & BroadcastMsg) => {
        if (raw?.key !== 'broadcast' || raw.who !== PARTNER_WHO) return;
        switch (raw.eventType) {
          case 'live':
          case 'wait':
            touchPartner({ presence: raw.eventType });
            break;
          case 'media': {
            const now = (raw.data as NowPlaying | null) ?? null;
            touchPartner({ presence: 'live', now });
            onMediaChange(PARTNER_WHO, now);
            break;
          }
          case 'mediaLog':
            if (Array.isArray(raw.data)) savePartner(touchPartner({ log: raw.data }));
            break;
          case 'insight':
            if ((raw.data as MediaInsight | null)?.generatedAt)
              adoptInsight(raw.data as MediaInsight);
            break;
          case 'syncRequest':
            touchPartner({});
            sendSnapshot(true);
            if (get().insight) emit('insight', get().insight);
            break;
          default:
            touchPartner({});
            extraListeners.forEach(fn => fn(String(raw.eventType), raw.data));
        }
      });

      // 30초마다 지금 보는 콘텐츠 상태를 서로 갱신
      let beat = 0;
      setInterval(() => {
        beat += 1;
        sendSnapshot(beat % LOG_SYNC_EVERY === 0);
      }, LIVE_SYNC_MS);

      // 재생 항목이 바뀌거나 재생/정지가 바뀌면 다음 하트비트를 기다리지 않고 바로 알린다
      let lastKey = nowKey(useMediaStore.getState().now);
      lastMedia[MY_WHO] = mediaKey(useMediaStore.getState().now);
      useMediaStore.subscribe(s => {
        const k = nowKey(s.now);
        if (k !== lastKey) {
          lastKey = k;
          emit('media', s.now);
          onMediaChange(MY_WHO, s.now);
        }
      });

      // 15분마다 성향 분석
      setInterval(() => {
        const at = get().nextInsightAt;
        if (at && Date.now() >= at) get().analyze(false);
      }, 30_000);

      AppState.addEventListener('change', st => {
        emit(st === 'active' ? 'live' : 'wait');
        if (st === 'active') emit('syncRequest');
      });
    },

    analyze: async (force = false) => {
      if (get().analyzing) return;
      set({ nextInsightAt: Date.now() + INSIGHT_EVERY_MS });

      if (!hasClaudeKey) {
        // 키가 없는 쪽은 상대가 만든 분석을 받아 쓴다
        emit('syncRequest');
        return;
      }
      const input = people();
      const hasData = input.some(p => p.log.length > 0 || p.now?.playing);
      if (!hasData) {
        settlePending(Date.now());
        return;
      }
      // 지난 분석 이후 달라진 게 없으면 API 를 부르지 않는다
      if (!force && get().insight?.signature === insightSignature(input)) return;

      const startedAt = Date.now();
      set({ analyzing: true, error: null });
      try {
        const { insight, usage } = await generateMediaInsight(input);
        const stamped = { ...insight, startedAt: new Date(startedAt).toISOString() };
        adoptInsight(stamped);
        emit('insight', stamped);
        onInsightUsage(usage);
      } catch (e) {
        set({ error: e instanceof Error ? e.message : String(e) });
        // 실패하면 이번 분석이 맡았던 '분석 중' 은 거둔다 (이후 변경분은 남김)
        settlePending(startedAt);
      } finally {
        set({ analyzing: false });
      }
    },
  };
});

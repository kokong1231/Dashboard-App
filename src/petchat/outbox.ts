import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

/*
 * 못 받은 메시지 전달 — 데스크톱 펫의 src/outbox.ts 와 같은 규약.
 *
 * 보낸 쪽: 모든 채팅은 상대가 받았다고 응답할 때까지 보관한다.
 *   chat-message { id, text, createdAt, delayMs }
 *   chat-ack     { ids: string[] }                  (받은 쪽 → 보낸 쪽)
 * 상대가 접속해 있는 동안 응답 없는 메시지를 RESEND_AFTER_MS 마다 다시 보낸다.
 *
 * 받은 쪽: 이미 받은 id 를 기억해 재전송이 와도 한 번만 보여 주고(응답은 매번),
 * DELAYED_AFTER_MS 넘게 늦게 온 메시지는 '오프라인 동안 온 메시지' 로 다룬다.
 */

const KEY_OUTBOX = 'petchat.outbox.v1';
const KEY_SEEN = 'petchat.inbox-seen.v1';

export const RESEND_AFTER_MS = 10_000;
export const DELAYED_AFTER_MS = 45_000;
export const OUTBOX_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const OUTBOX_MAX_ITEMS = 100;
const SEEN_MAX = 400;
/** 펫이 걸어가는 동안 붙잡아 두는 최대 시간 (도착 처리가 안 와도 결국 보낸다) */
export const HOLD_MAX_MS = 10_000;

export interface OutboxItem {
  id: string;
  text: string;
  createdAt: number;
  /** 마지막으로 보낸 시각 (메모리 전용) */
  lastSentAt?: number;
  /** 이 시각 전엔 자동 재전송하지 않는다 — 펫이 아직 걸어가는 중 (메모리 전용) */
  holdUntil?: number;
}

type Persisted = Omit<OutboxItem, 'lastSentAt' | 'holdUntil'>;

export function wirePayload(item: OutboxItem, now: number) {
  return {
    id: item.id,
    text: item.text,
    createdAt: item.createdAt,
    // 보낸 쪽이 잰 지연 — 받는 쪽이 시계 차이에 휘둘리지 않게
    delayMs: Math.max(0, now - item.createdAt),
  };
}

/** 지금 (다시) 보낼 차례인 메시지 */
export function dueItems(items: OutboxItem[], now: number): OutboxItem[] {
  return items.filter(
    i =>
      (i.holdUntil == null || i.holdUntil <= now) &&
      (i.lastSentAt == null || now - i.lastSentAt >= RESEND_AFTER_MS),
  );
}

export function pruneOld(items: Persisted[], now: number): Persisted[] {
  return items.filter(
    i => i && typeof i.id === 'string' && now - Number(i.createdAt) < OUTBOX_MAX_AGE_MS,
  );
}

function strip(items: OutboxItem[]): Persisted[] {
  return items.map(({ id, text, createdAt }) => ({ id, text, createdAt }));
}

interface OutboxState {
  items: OutboxItem[];
  seen: string[];
  loaded: boolean;

  load: () => Promise<void>;
  enqueue: (item: OutboxItem) => void;
  markSent: (ids: string[], at: number) => void;
  release: (ids: string[]) => void;
  ack: (ids: string[]) => void;
  /** 처음 받은 id 면 true (그리고 기억한다) */
  noteReceived: (id: string) => boolean;
}

export const useOutboxStore = create<OutboxState>((set, get) => {
  const persistItems = (items: OutboxItem[]) =>
    AsyncStorage.setItem(KEY_OUTBOX, JSON.stringify(strip(items))).catch(() => {});
  const persistSeen = (seen: string[]) =>
    AsyncStorage.setItem(KEY_SEEN, JSON.stringify(seen)).catch(() => {});

  return {
    items: [],
    seen: [],
    loaded: false,

    load: async () => {
      if (get().loaded) return;
      try {
        const [rawItems, rawSeen] = await Promise.all([
          AsyncStorage.getItem(KEY_OUTBOX),
          AsyncStorage.getItem(KEY_SEEN),
        ]);
        const stored = rawItems ? (JSON.parse(rawItems) as Persisted[]) : [];
        const seen = rawSeen ? (JSON.parse(rawSeen) as string[]) : [];
        const restored = Array.isArray(stored) ? pruneOld(stored, Date.now()) : [];
        // 불러오는 사이 새로 쌓인 것과 합친다
        const fresh = get().items.filter(i => !restored.some(r => r.id === i.id));
        set({
          items: [...restored, ...fresh].slice(-OUTBOX_MAX_ITEMS),
          seen: Array.isArray(seen)
            ? [...new Set([...seen.filter(x => typeof x === 'string'), ...get().seen])].slice(
                -SEEN_MAX,
              )
            : get().seen,
          loaded: true,
        });
      } catch {
        set({ loaded: true });
      }
    },

    enqueue: item =>
      set(s => {
        const items = [...s.items.filter(i => i.id !== item.id), item].slice(-OUTBOX_MAX_ITEMS);
        persistItems(items);
        return { items };
      }),

    markSent: (ids, at) =>
      set(s => ({
        items: s.items.map(i =>
          ids.includes(i.id) ? { ...i, lastSentAt: at, holdUntil: undefined } : i,
        ),
      })),

    release: ids =>
      set(s => ({
        items: s.items.map(i => (ids.includes(i.id) ? { ...i, holdUntil: undefined } : i)),
      })),

    ack: ids =>
      set(s => {
        const items = s.items.filter(i => !ids.includes(i.id));
        if (items.length === s.items.length) return s;
        persistItems(items);
        return { items };
      }),

    noteReceived: id => {
      if (get().seen.includes(id)) return false;
      const seen = [...get().seen, id].slice(-SEEN_MAX);
      persistSeen(seen);
      set({ seen });
      return true;
    },
  };
});

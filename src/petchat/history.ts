import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

// ── 채팅 기록 ────────────────────────────────────────────────────────────────
// 데스크톱 펫은 그날 기록만 남기지만 폰은 채팅이 주 역할이라 날짜를 넘겨도
// 최근 HISTORY_MAX 개를 남긴다. 받은 그림(data URL)은 용량이 커서 최근 몇 장만
// 보관하고 나머지는 '[그림]' 자리표시만 남긴다.

const KEY_HISTORY = 'petchat.history.v1';
export const HISTORY_MAX = 500;
const IMAGES_KEPT = 12;
const SAVE_DEBOUNCE_MS = 500;

export interface ChatEntry {
  id: string;
  who: string;
  text: string;
  /** 쓴 시각 (늦게 도착한 메시지는 원래 시각) */
  timestamp: number;
  imageUrl?: string;
  /** 그림이 있었지만 용량 때문에 지움 */
  imageDropped?: boolean;
  /** 데스크톱 ohs 펫에서 보낸 내 메시지 */
  fromPc?: boolean;
  /** 오프라인 동안 쓰여 늦게 도착한 메시지 */
  late?: boolean;
}

/** 시간순으로 끼워 넣는다 (id 중복은 무시) */
export function mergeEntries(list: ChatEntry[], add: ChatEntry[]): ChatEntry[] {
  const known = new Set(list.map(e => e.id));
  const fresh = add.filter(e => !known.has(e.id) && (known.add(e.id), true));
  if (fresh.length === 0) return list;
  return [...list, ...fresh].sort((a, b) => a.timestamp - b.timestamp).slice(-HISTORY_MAX);
}

/** 저장용 — 오래된 그림은 덜어 낸다 */
export function forStorage(list: ChatEntry[]): ChatEntry[] {
  let kept = 0;
  const out: ChatEntry[] = [];
  for (let i = list.length - 1; i >= 0; i--) {
    const e = list[i];
    if (e.imageUrl && kept >= IMAGES_KEPT) {
      out.push({ ...e, imageUrl: undefined, imageDropped: true });
    } else {
      if (e.imageUrl) kept++;
      out.push(e);
    }
  }
  return out.reverse();
}

interface HistoryState {
  entries: ChatEntry[];
  loaded: boolean;
  /** 마지막으로 확인하지 않은 늦은 메시지 수 */
  lateUnseen: number;

  load: () => Promise<void>;
  add: (entries: ChatEntry[]) => void;
  has: (id: string) => boolean;
  clearLate: () => void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export const useHistoryStore = create<HistoryState>((set, get) => {
  const scheduleSave = () => {
    if (!get().loaded) return; // 복원 전엔 저장본을 덮어쓰지 않는다
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      const data = forStorage(get().entries);
      AsyncStorage.setItem(KEY_HISTORY, JSON.stringify(data)).catch(() =>
        // 용량 초과 — 그림을 모두 빼고 글만이라도 남긴다
        AsyncStorage.setItem(
          KEY_HISTORY,
          JSON.stringify(
            data.map(({ imageUrl, ...rest }) =>
              imageUrl ? { ...rest, imageDropped: true } : rest,
            ),
          ),
        ).catch(() => {}),
      );
    }, SAVE_DEBOUNCE_MS);
  };

  return {
    entries: [],
    loaded: false,
    lateUnseen: 0,

    load: async () => {
      if (get().loaded) return;
      let saved: ChatEntry[] = [];
      try {
        const raw = await AsyncStorage.getItem(KEY_HISTORY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) {
          saved = parsed.filter(
            (e: ChatEntry) => e && typeof e.id === 'string' && typeof e.timestamp === 'number',
          );
        }
      } catch {
        // 깨진 기록은 버린다
      }
      set({ entries: mergeEntries(saved, get().entries), loaded: true });
      scheduleSave();
    },

    add: entries => {
      const before = get().entries;
      const next = mergeEntries(before, entries);
      if (next === before) return;
      const lateAdded = entries.filter(e => e.late && !before.some(b => b.id === e.id)).length;
      set({ entries: next, lateUnseen: get().lateUnseen + lateAdded });
      scheduleSave();
    },

    has: id => get().entries.some(e => e.id === id),

    clearLate: () => set({ lateUnseen: 0 }),
  };
});

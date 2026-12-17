import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MediaServiceId, getMediaService } from '@/constants/mediaServices';
import { ProbeMessage, resolveTitle } from '@/utils/mediaProbe';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface NowPlaying {
  serviceId: MediaServiceId;
  title: string;
  artist: string;
  playing: boolean;
  /** 지금 항목이 재생되기 시작한 시각 (ISO) */
  since: string;
  updatedAt: string;
}

export interface MediaLogEntry {
  serviceId: MediaServiceId;
  title: string;
  artist: string;
  kind: 'video' | 'music';
  /** 누적 재생 시간(초) */
  seconds: number;
  firstAt: string;
  lastAt: string;
}

interface MediaState {
  /** 미디어 덱에 열려 있는 서비스 (null = 아이콘 그리드) */
  serviceId: MediaServiceId | null;
  /** 미디어 덱을 대시보드 전체로 펼쳤는지 */
  expanded: boolean;
  now: NowPlaying | null;
  log: MediaLogEntry[];
  hydrated: boolean;
  /** 미디어 음소거 (다섯 손가락 터치·버튼으로 전환) */
  muted: boolean;

  toggleMute: () => void;
  hydrate: () => Promise<void>;
  open: (id: MediaServiceId) => void;
  close: () => void;
  setExpanded: (on: boolean) => void;
  onProbe: (id: MediaServiceId, msg: ProbeMessage) => void;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const LOG_KEY = 'media.log.v1';
const MAX_ENTRIES = 200;
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
/** 이보다 짧게 스친 항목은 기록하지 않는다 */
const MIN_SECONDS = 20;
const COMMIT_EVERY_MS = 30_000;

// ── Session accounting (렌더와 무관한 내부 상태) ─────────────────────────────

let segStart: number | null = null; // 현재 재생 구간 시작(ms)
let segKey: string | null = null;
let commitTimer: ReturnType<typeof setInterval> | null = null;

const keyOf = (id: string, title: string) => `${id}|${title.trim().toLowerCase()}`;

function prune(log: MediaLogEntry[]): MediaLogEntry[] {
  const cutoff = Date.now() - RETENTION_MS;
  return log
    .filter(e => new Date(e.lastAt).getTime() >= cutoff)
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt))
    .slice(0, MAX_ENTRIES);
}

function persist(log: MediaLogEntry[]) {
  AsyncStorage.setItem(LOG_KEY, JSON.stringify(log)).catch(() => {});
}

// ── Store ─────────────────────────────────────────────────────────────────────

export const useMediaStore = create<MediaState>((set, get) => {
  /** 진행 중인 재생 구간을 로그에 반영하고, 계속 재생 중이면 구간을 이어서 연다 */
  const commit = (stillPlaying: boolean) => {
    const { now, log } = get();
    const t = Date.now();
    if (segStart != null && now && segKey === keyOf(now.serviceId, now.title)) {
      const secs = Math.round((t - segStart) / 1000);
      const at = new Date(t).toISOString();
      const k = segKey;
      const idx = log.findIndex(e => keyOf(e.serviceId, e.title) === k);
      let next = log;
      if (idx >= 0) {
        next = [...log];
        next[idx] = {
          ...next[idx],
          seconds: next[idx].seconds + secs,
          artist: now.artist || next[idx].artist,
          lastAt: at,
        };
      } else if (secs >= MIN_SECONDS) {
        const svc = getMediaService(now.serviceId);
        next = [
          {
            serviceId: now.serviceId,
            title: now.title,
            artist: now.artist,
            kind: svc?.kind ?? 'video',
            seconds: secs,
            firstAt: new Date(segStart).toISOString(),
            lastAt: at,
          },
          ...log,
        ];
      } else {
        // 아직 최소 시간 미달 — 구간을 끊지 않고 계속 누적
        if (stillPlaying) return;
      }
      if (next !== log) {
        next = prune(next);
        set({ log: next });
        persist(next);
      }
    }
    segStart = stillPlaying ? t : null;
    segKey = stillPlaying && now ? keyOf(now.serviceId, now.title) : null;
  };

  return {
    serviceId: null,
    expanded: false,
    now: null,
    log: [],
    hydrated: false,
    muted: false,

    toggleMute: () => set({ muted: !get().muted }),

    hydrate: async () => {
      if (get().hydrated) return;
      try {
        const raw = await AsyncStorage.getItem(LOG_KEY);
        if (raw) set({ log: prune(JSON.parse(raw) as MediaLogEntry[]) });
      } catch {
        // 손상된 캐시는 무시
      }
      set({ hydrated: true });
      if (!commitTimer) {
        commitTimer = setInterval(() => {
          if (get().now?.playing) commit(true);
        }, COMMIT_EVERY_MS);
      }
    },

    open: id => {
      if (get().serviceId === id) return;
      commit(false);
      set({ serviceId: id, now: null });
    },

    close: () => {
      commit(false);
      set({ serviceId: null, now: null, expanded: false });
    },

    setExpanded: on => set({ expanded: on }),

    onProbe: (id, msg) => {
      if (get().serviceId !== id) return;
      const title = resolveTitle(msg);
      const artist = msg.artist.trim();
      const prev = get().now;
      const t = new Date().toISOString();
      const sameItem = prev && prev.serviceId === id && prev.title === title;

      // 항목이 바뀌었거나 재생이 멈췄으면 지금까지의 구간을 정리
      if (prev && (!sameItem || (prev.playing && !msg.playing))) commit(false);

      const nextNow: NowPlaying = {
        serviceId: id,
        title,
        artist: artist || (sameItem ? prev!.artist : ''),
        playing: msg.playing,
        since: sameItem && prev ? prev.since : t,
        updatedAt: t,
      };
      // 아무것도 재생된 적 없는 탐색 상태는 "지금 보는 중"으로 치지 않는다
      if (!msg.playing && !title && !prev) return;
      set({ now: nextNow });

      if (msg.playing && segStart == null) {
        segStart = Date.now();
        segKey = keyOf(id, title);
      }
    },
  };
});

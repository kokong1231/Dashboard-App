// 캐릭터가 돌아다닐 수 있는 섹션들의 화면 좌표 (measureInWindow 기준)
// 렌더와 무관한 값이라 스토어 대신 모듈 Map 으로 공유한다.

export interface SectionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const sectionRects = new Map<number, SectionRect>();

// ── 꽃가루 먼지 ──────────────────────────────────────────────────────────────
// 몽글이가 한동안 들르지 않은 섹션엔 꽃가루가 쌓이고, 와서 청소하면 걷힌다.

const APP_START = Date.now();
/** 마지막으로 들른 뒤 이만큼 지나면 쌓이기 시작 */
export const DUST_START_MS = 3 * 60_000;
/** 이만큼 지나면 가장 많이 쌓인 상태 */
export const DUST_FULL_MS = 10 * 60_000;

const lastVisit = new Map<number, number>();

export function dustLevel(id: number, now = Date.now()): number {
  const since = now - (lastVisit.get(id) ?? APP_START) - DUST_START_MS;
  return Math.max(0, Math.min(1, since / (DUST_FULL_MS - DUST_START_MS)));
}

/** 몽글이가 머무는 동안은 쌓이지 않게 */
export function markVisited(id: number) {
  lastVisit.set(id, Date.now());
}

type CleanListener = (id: number, durMs: number) => void;
const cleanListeners = new Set<CleanListener>();

export function onClean(fn: CleanListener) {
  cleanListeners.add(fn);
  return () => {
    cleanListeners.delete(fn);
  };
}

/** 청소 시작 알림 — durMs 동안 먼지가 서서히 걷힌다 */
export function cleanSection(id: number, durMs: number) {
  lastVisit.set(id, Date.now() + durMs);
  cleanListeners.forEach(fn => fn(id, durMs));
}

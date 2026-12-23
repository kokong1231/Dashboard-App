// 캐릭터가 돌아다닐 수 있는 섹션들의 화면 좌표 (measureInWindow 기준)
// 렌더와 무관한 값이라 스토어 대신 모듈 Map 으로 공유한다.

export interface SectionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const sectionRects = new Map<number, SectionRect>();

// ── 쌓이는 더미 ─────────────────────────────────────────────────────────────
// 내리는 것(눈·비·꽃잎·낙엽)은 치운 직후부터 다시 실시간으로 쌓이고, 몽글이가 와서 치우면 걷힌다.

const APP_START = Date.now();
/** 치운 뒤 바로 다시 쌓이기 시작 */
export const DUST_START_MS = 0;
/** 이만큼 지나면 가장 많이 쌓인 상태 */
export const DUST_FULL_MS = 8 * 60_000;

const lastVisit = new Map<number, number>();

export function dustLevel(id: number, now = Date.now()): number {
  const since = now - (lastVisit.get(id) ?? APP_START) - DUST_START_MS;
  return Math.max(0, Math.min(1, since / (DUST_FULL_MS - DUST_START_MS)));
}

type CleanListener = (id: number, durMs: number) => void;
const cleanListeners = new Set<CleanListener>();

export function onClean(fn: CleanListener) {
  cleanListeners.add(fn);
  return () => {
    cleanListeners.delete(fn);
  };
}

/** 청소 시작 알림 — durMs 동안 꽃잎이 서서히 걷힌다 */
export function cleanSection(id: number, durMs: number) {
  lastVisit.set(id, Date.now() + durMs);
  cleanListeners.forEach(fn => fn(id, durMs));
}

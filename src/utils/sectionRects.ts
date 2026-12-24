// 캐릭터가 돌아다닐 수 있는 섹션들의 화면 좌표 (measureInWindow 기준)
// 렌더와 무관한 값이라 스토어 대신 모듈 Map 으로 공유한다.

export interface SectionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const sectionRects = new Map<number, SectionRect>();

// ── 가려진 섹션 ──────────────────────────────────────────────────────────────
// 마을 지도가 떠 있는 섹션은 목록에서 빼 둔다 — 캐릭터·손님·장난이 숨은 섹션처럼 건너뛴다.
// 빼 둔 동안 잰 위치는 따로 들고 있다가, 풀 때 돌려놓는다.
const blocked = new Map<number, SectionRect | null>();
const blockListeners = new Set<() => void>();
const notifyBlock = () => blockListeners.forEach(fn => fn());

/** 섹션 위치 등록(null 이면 해제) */
export function setSectionRect(id: number, rect: SectionRect | null) {
  if (blocked.has(id)) {
    blocked.set(id, rect);
    notifyBlock();
  } else if (rect) sectionRects.set(id, rect);
  else sectionRects.delete(id);
}

export function blockSection(id: number, on: boolean) {
  if (on === blocked.has(id)) return;
  if (on) {
    blocked.set(id, sectionRects.get(id) ?? null);
    sectionRects.delete(id);
  } else {
    const rect = blocked.get(id);
    blocked.delete(id);
    if (rect) sectionRects.set(id, rect);
  }
  notifyBlock();
}

export const isSectionBlocked = (id: number) => blocked.has(id);

/** 가려진 섹션들이 차지한 자리 (window 좌표) */
export const blockedRects = () => [...blocked.values()].filter((r): r is SectionRect => r !== null);

export function onBlockChange(fn: () => void) {
  blockListeners.add(fn);
  return () => {
    blockListeners.delete(fn);
  };
}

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

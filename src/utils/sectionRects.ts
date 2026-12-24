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
// 마을 지도가 떠 있는 섹션은 목록에서 빼 둔다 — 캐릭터·장난·글리치가 숨은 섹션처럼 건너뛴다.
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

// ── 신호 오염 ───────────────────────────────────────────────────────────────
// 후드 캐릭터가 한동안 들르지 않은 섹션은 신호가 오염돼 치지직이 점점 심해지고,
// 와서 노트북으로 패치하면 정상으로 돌아온다.

const APP_START = Date.now();
/** 마지막으로 들른 뒤 이만큼 지나면 경고(WARN) 시작 */
export const CORRUPT_START_MS = 3 * 60_000;
/** 이만큼 지나면 최대 위험 */
export const CORRUPT_FULL_MS = 10 * 60_000;

const lastVisit = new Map<number, number>();

/** 0 = 정상, 0 초과 ~ 1 = 오염 정도 */
export function corruptionLevel(id: number, now = Date.now()): number {
  const since = now - (lastVisit.get(id) ?? APP_START) - CORRUPT_START_MS;
  if (since <= 0) return 0;
  return Math.min(1, 0.001 + since / (CORRUPT_FULL_MS - CORRUPT_START_MS));
}

/** 0 정상 · 1 경고 · 2 주의 · 3 위험 */
export type Tier = 0 | 1 | 2 | 3;
export function tierOf(level: number): Tier {
  if (level <= 0) return 0;
  if (level < 0.35) return 1;
  if (level < 0.7) return 2;
  return 3;
}

/** 캐릭터가 머무는 동안은 오염되지 않게 */
export function markVisited(id: number) {
  lastVisit.set(id, Date.now());
}

type RepairListener = (id: number, durMs: number) => void;
const repairListeners = new Set<RepairListener>();

export function onRepair(fn: RepairListener) {
  repairListeners.add(fn);
  return () => {
    repairListeners.delete(fn);
  };
}

/** 패치 시작 알림 — durMs 동안 노이즈가 잦아들고 끝나면 정상 복구 */
export function repairSection(id: number, durMs: number) {
  lastVisit.set(id, Date.now() + durMs);
  repairListeners.forEach(fn => fn(id, durMs));
}

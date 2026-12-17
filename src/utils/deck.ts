export type DeckButtonType = 'empty' | 'app' | 'shortcut' | 'url' | 'text';

export interface DeckButton {
  slot: number;
  id: string;
  type: DeckButtonType;
  label: string;
  keysLabel?: string;
  hasIcon: boolean;
}

export interface DeckPage {
  id: string;
  name: string;
  rows: number;
  cols: number;
  /** rows*cols 개, slot = 페이지 안 위치 */
  buttons: DeckButton[];
}

export interface DeckPayload {
  version: string;
  pages: DeckPage[];
}

export interface DeckStatus {
  version: string;
  running: string[];
  accessibility: boolean;
}

export type DeckConn = 'unpaired' | 'connecting' | 'online' | 'offline';

export const DECK_PORT = 7337;

/** 사용자 입력을 `host:port` 로 정규화한다. 형식이 잘못되면 null. */
export function normalizeHost(input: string): string | null {
  let s = input.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  s = s.replace(/\/+$/, '');
  const m = /^([A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?)(?::(\d{1,5}))?$/.exec(s);
  if (!m) return null;
  const port = m[3] ? Number(m[3]) : DECK_PORT;
  if (port < 1 || port > 65535) return null;
  return `${m[1]}:${port}`;
}

export function isValidCode(s: string): boolean {
  return /^\d{4}$/.test(s);
}

/** 상태 폴링 실패 시 연결 상태: 401 은 짝맺음 해제, 나머지는 오프라인. */
export function nextConnOnError(err: unknown): 'unpaired' | 'offline' {
  const e = err as { isAxiosError?: boolean; response?: { status?: number } } | null;
  return e?.isAxiosError === true && e.response?.status === 401 ? 'unpaired' : 'offline';
}

export function shouldRefetchDeck(current: string | null, status: DeckStatus): boolean {
  return current === null || current !== status.version;
}

/** 덱의 페이지 목록. 페이지 이전 버전 에이전트({ buttons }) 응답은 2×4 한 페이지로 감싼다. */
export function deckPages(deck: DeckPayload | null): DeckPage[] {
  if (!deck) return [];
  if (Array.isArray(deck.pages)) return deck.pages;
  const legacy = (deck as unknown as { buttons?: DeckButton[] }).buttons;
  return Array.isArray(legacy)
    ? [{ id: 'legacy', name: '1', rows: 2, cols: 4, buttons: legacy }]
    : [];
}

export function clampPageIndex(index: number, count: number): number {
  return Math.max(0, Math.min(count - 1, index));
}

/** 덱을 다시 받아와도 보던 페이지(id)를 유지하고, 사라졌으면 같은 위치(범위 안)로. */
export function resolvePageIndex(
  pages: DeckPage[],
  sel: { id: string | null; index: number },
): number {
  const byId = sel.id === null ? -1 : pages.findIndex(p => p.id === sel.id);
  return byId >= 0 ? byId : clampPageIndex(sel.index, pages.length);
}

export const PAGE_SWIPE_THRESHOLD = 50;

/** 가로 스와이프 거리(dx) 로 다음 페이지 위치. 왼쪽으로 밀면 다음 페이지. */
export function swipePageIndex(
  index: number,
  dx: number,
  count: number,
  threshold = PAGE_SWIPE_THRESHOLD,
): number {
  if (dx <= -threshold) return clampPageIndex(index + 1, count);
  if (dx >= threshold) return clampPageIndex(index - 1, count);
  return index;
}

/** 칸이 작아지는 배치(5열 이상 또는 3행 이상)면 글자/아이콘을 줄인다. */
export function isCompactGrid(rows: number, cols: number): boolean {
  return cols >= 5 || rows >= 3;
}

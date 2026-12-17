export type DeckButtonType = 'empty' | 'app' | 'shortcut' | 'url';

export interface DeckButton {
  slot: number;
  id: string;
  type: DeckButtonType;
  label: string;
  keysLabel?: string;
  hasIcon: boolean;
}

export interface DeckPayload {
  version: string;
  buttons: DeckButton[];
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

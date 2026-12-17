import {
  clampPageIndex,
  deckPages,
  DeckButton,
  DeckPage,
  isCompactGrid,
  isValidCode,
  nextConnOnError,
  normalizeHost,
  resolvePageIndex,
  shouldRefetchDeck,
  swipePageIndex,
} from '../src/utils/deck';

const status = (version: string) => ({ version, running: [], accessibility: true });

describe('normalizeHost', () => {
  it('adds default port', () => {
    expect(normalizeHost('192.168.0.12')).toBe('192.168.0.12:7337');
    expect(normalizeHost('mac.local')).toBe('mac.local:7337');
  });
  it('strips scheme, slashes and spaces, keeps port', () => {
    expect(normalizeHost(' http://192.168.0.12:8000/ ')).toBe('192.168.0.12:8000');
  });
  it('rejects invalid input', () => {
    expect(normalizeHost('')).toBeNull();
    expect(normalizeHost('a b')).toBeNull();
    expect(normalizeHost('1.2.3.4:99999')).toBeNull();
  });
});

describe('isValidCode', () => {
  it('accepts exactly 4 digits', () => {
    expect(isValidCode('0420')).toBe(true);
    expect(isValidCode('420')).toBe(false);
    expect(isValidCode('04200')).toBe(false);
    expect(isValidCode('04a0')).toBe(false);
  });
});

describe('nextConnOnError', () => {
  it('401 means unpaired', () => {
    expect(nextConnOnError({ isAxiosError: true, response: { status: 401 } })).toBe('unpaired');
  });
  it('timeouts and network errors mean offline', () => {
    expect(nextConnOnError({ isAxiosError: true, code: 'ECONNABORTED' })).toBe('offline');
    expect(nextConnOnError(new Error('Network Error'))).toBe('offline');
  });
});

describe('shouldRefetchDeck', () => {
  it('refetches when no deck or version changed', () => {
    expect(shouldRefetchDeck(null, status('v1'))).toBe(true);
    expect(shouldRefetchDeck('v1', status('v2'))).toBe(true);
    expect(shouldRefetchDeck('v1', status('v1'))).toBe(false);
  });
});

const btn = (slot: number): DeckButton => ({
  slot,
  id: `b${slot}`,
  type: 'empty',
  label: '',
  hasIcon: false,
});
const pg = (id: string): DeckPage => ({
  id,
  name: id,
  rows: 1,
  cols: 2,
  buttons: [btn(0), btn(1)],
});

describe('deckPages', () => {
  it('returns pages, or [] without a deck', () => {
    const pages = [pg('a'), pg('b')];
    expect(deckPages({ version: 'v', pages })).toBe(pages);
    expect(deckPages(null)).toEqual([]);
  });
  it('wraps a legacy (pre-pages) payload as one 2x4 page', () => {
    const buttons = Array.from({ length: 8 }, (_, i) => btn(i));
    const legacy = { version: 'v', buttons } as unknown as Parameters<typeof deckPages>[0];
    expect(deckPages(legacy)).toEqual([{ id: 'legacy', name: '1', rows: 2, cols: 4, buttons }]);
  });
});

describe('clampPageIndex', () => {
  it('keeps index within 0..count-1', () => {
    expect(clampPageIndex(2, 3)).toBe(2);
    expect(clampPageIndex(5, 3)).toBe(2);
    expect(clampPageIndex(-1, 3)).toBe(0);
    expect(clampPageIndex(3, 0)).toBe(0);
  });
});

describe('resolvePageIndex', () => {
  const pages = [pg('a'), pg('b'), pg('c')];
  it('follows the page id when it still exists', () => {
    expect(resolvePageIndex(pages, { id: 'c', index: 0 })).toBe(2);
  });
  it('falls back to the clamped index when the page is gone', () => {
    expect(resolvePageIndex(pages, { id: 'zzz', index: 1 })).toBe(1);
    expect(resolvePageIndex(pages, { id: 'zzz', index: 7 })).toBe(2);
    expect(resolvePageIndex(pages, { id: null, index: 0 })).toBe(0);
  });
});

describe('swipePageIndex', () => {
  it('swipe left goes to the next page, right to the previous, past threshold only', () => {
    expect(swipePageIndex(0, -80, 3)).toBe(1);
    expect(swipePageIndex(1, 80, 3)).toBe(0);
    expect(swipePageIndex(1, -20, 3)).toBe(1);
    expect(swipePageIndex(2, -80, 3)).toBe(2);
    expect(swipePageIndex(0, 80, 3)).toBe(0);
  });
});

describe('isCompactGrid', () => {
  it('is compact for 5+ columns or 3+ rows', () => {
    expect(isCompactGrid(2, 4)).toBe(false);
    expect(isCompactGrid(2, 5)).toBe(true);
    expect(isCompactGrid(3, 4)).toBe(true);
    expect(isCompactGrid(1, 2)).toBe(false);
  });
});

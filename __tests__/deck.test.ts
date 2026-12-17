import { isValidCode, nextConnOnError, normalizeHost, shouldRefetchDeck } from '../src/utils/deck';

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

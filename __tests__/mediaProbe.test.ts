import { MEDIA_PROBE_JS, ProbeMessage, resolveTitle } from '../src/utils/mediaProbe';

const base: ProbeMessage = {
  type: 'media',
  playing: true,
  title: '',
  artist: '',
  album: '',
  docTitle: '쿠팡플레이',
  url: 'https://www.coupangplay.com/play/abc/episode',
};

test('Media Session 제목이 가장 우선', () => {
  expect(resolveTitle({ ...base, title: 'MS', domTitle: 'DOM' })).toBe('MS');
});

test('문서 제목이 서비스 이름뿐이면 플레이어 화면의 제목을 쓴다 (쿠팡플레이)', () => {
  expect(resolveTitle({ ...base, domTitle: 'SNL 코리아: 1화' })).toBe('SNL 코리아: 1화');
});

test('플레이어 제목도 없으면 빈 문자열', () => {
  expect(resolveTitle(base)).toBe('');
  expect(resolveTitle({ ...base, domTitle: '  ' })).toBe('');
});

test('쓸 만한 문서 제목은 플레이어 제목보다 먼저', () => {
  expect(resolveTitle({ ...base, docTitle: '어떤 영상 - YouTube', domTitle: 'X' })).toBe(
    '어떤 영상',
  );
});

test('주입 스크립트가 쿠팡플레이 플레이어 제목을 읽어 보낸다', () => {
  const posted: string[] = [];
  const el = (textContent: string) => ({ textContent });
  const nodes: Record<string, { textContent: string }> = {
    '.back-button .title': el('SNL 코리아'),
    '.back-button .subtitle': el(':  1화 '),
  };
  const doc = {
    querySelectorAll: () => [],
    querySelector: (s: string) => nodes[s] ?? null,
    title: '쿠팡플레이',
    addEventListener() {},
  };
  const win = { ReactNativeWebView: { postMessage: (m: string) => posted.push(m) } };
  const loc = { pathname: '/play/a/episode', href: 'https://www.coupangplay.com/play/a/episode' };
  // eslint-disable-next-line no-new-func
  new Function(
    'window',
    'document',
    'navigator',
    'location',
    'setInterval',
    'setTimeout',
    MEDIA_PROBE_JS,
  )(
    win,
    doc,
    {},
    loc,
    () => {},
    () => {},
  );
  const msg = JSON.parse(posted[0]);
  expect(msg.domTitle).toBe('SNL 코리아: 1화');
  expect(resolveTitle(msg)).toBe('SNL 코리아: 1화');
});

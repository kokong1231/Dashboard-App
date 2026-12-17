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

test('플레이어 화면 제목이 문서 제목보다 먼저 (wavve VOD 는 회차까지 나온다)', () => {
  expect(
    resolveTitle({ ...base, docTitle: '나 혼자 산다 : 웨이브', domTitle: '나 혼자 산다 677회' }),
  ).toBe('나 혼자 산다 677회');
});

test('플레이어 제목이 없으면 문서 제목 정리본', () => {
  expect(resolveTitle({ ...base, docTitle: '어떤 영상 - YouTube' })).toBe('어떤 영상');
  expect(resolveTitle({ ...base, docTitle: '나 혼자 산다 : 웨이브' })).toBe('나 혼자 산다');
});

test('wavve 실시간: 문서 제목 Wavve(웨이브) 는 제목으로 쓰지 않는다', () => {
  expect(resolveTitle({ ...base, docTitle: 'Wavve(웨이브)' })).toBe('');
  expect(
    resolveTitle({ ...base, docTitle: 'Wavve(웨이브)', domTitle: 'KBS 1TV 생활의 발견 스페셜' }),
  ).toBe('KBS 1TV 생활의 발견 스페셜');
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

test('주입 스크립트가 wavve 플레이어 상단 제목을 읽어 보낸다', () => {
  const posted: string[] = [];
  const nodes: Record<string, { textContent: string }> = {
    '.top-area-hd .text-info': { textContent: ' 나 혼자 산다 677회 ' },
  };
  const doc = {
    querySelectorAll: () => [],
    querySelector: (s: string) => nodes[s] ?? null,
    title: '나 혼자 산다 : 웨이브',
    addEventListener() {},
  };
  const win = { ReactNativeWebView: { postMessage: (m: string) => posted.push(m) } };
  const loc = { pathname: '/player/stream/vod', href: 'https://www.wavve.com/player/stream/vod' };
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
  expect(JSON.parse(posted[0]).domTitle).toBe('나 혼자 산다 677회');
});

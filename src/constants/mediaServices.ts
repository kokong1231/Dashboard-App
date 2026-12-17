// 미디어 덱에서 바로 열 수 있는 스트리밍 서비스 목록

// 넷플릭스는 앱 WebView 재생을 거부(오류 1044)해서 목록에서 뺐다
export type MediaServiceId = 'youtube' | 'ytmusic' | 'wavve' | 'tving' | 'disney' | 'coupangplay';

export interface MediaService {
  id: MediaServiceId;
  /** 화면 표시용 이름 */
  name: string;
  /** 터미널 톤에서 쓰는 짧은 코드 */
  code: string;
  /** 아이콘 타일 가운데 글리프 */
  glyph: string;
  /** 서비스 고유 색 — 포인트로만 쓴다 */
  color: string;
  url: string;
  kind: 'video' | 'music';
  /** 모바일 웹이 앱 설치 화면으로 막는 서비스는 데스크톱 UA로 연다 */
  desktop?: boolean;
  /** 로그인 전에만 뜨는 홍보 페이지 → 로그인 화면으로 바로 보낸다 */
  promoRedirect?: { match: RegExp; to: string };
}

export const MEDIA_SERVICES: MediaService[] = [
  {
    id: 'youtube',
    name: 'YouTube',
    code: 'YTUBE',
    glyph: '▶',
    color: '#FF0033',
    url: 'https://m.youtube.com/',
    kind: 'video',
  },
  {
    id: 'ytmusic',
    name: 'YouTube Music',
    code: 'YTMSC',
    glyph: '♫',
    color: '#FF4E45',
    url: 'https://music.youtube.com/',
    kind: 'music',
  },
  {
    id: 'wavve',
    name: 'wavve',
    code: 'WAVVE',
    glyph: 'W',
    color: '#1F6BFF',
    url: 'https://www.wavve.com/',
    kind: 'video',
    // 모바일 UA 면 m.wavve.com 으로 보내 재생이 막힌다 → X11 데스크톱 UA 로 www 를 쓴다
    desktop: true,
  },
  {
    id: 'tving',
    name: 'TVING',
    code: 'TVING',
    glyph: 'T',
    color: '#FF153C',
    url: 'https://www.tving.com/',
    kind: 'video',
    desktop: true,
    // 비로그인 상태면 / → /onboarding(가입 홍보)로 넘어간다. 로그인 후엔 콘텐츠 홈이 뜬다.
    promoRedirect: { match: /tving\.com\/onboarding/, to: 'https://www.tving.com/account/login' },
  },
  {
    id: 'disney',
    name: 'Disney+',
    code: 'DSNY+',
    glyph: 'D+',
    color: '#1A6DFF',
    url: 'https://www.disneyplus.com/',
    kind: 'video',
    desktop: true,
  },
  {
    id: 'coupangplay',
    name: 'Coupang Play',
    code: 'CPLAY',
    glyph: 'C▸',
    color: '#00B5F1',
    url: 'https://www.coupangplay.com/',
    kind: 'video',
    desktop: true,
  },
];

export const MEDIA_SERVICE_MAP: Record<MediaServiceId, MediaService> = MEDIA_SERVICES.reduce(
  (acc, s) => ({ ...acc, [s.id]: s }),
  {} as Record<MediaServiceId, MediaService>,
);

export function getMediaService(id: string | null | undefined): MediaService | null {
  if (!id) return null;
  return MEDIA_SERVICE_MAP[id as MediaServiceId] ?? null;
}

// 기본 Android WebView UA 의 "; wv" 토큰 때문에 Google 등이 로그인/재생을 막는다.
export const MOBILE_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

// 태블릿 대시보드라 데스크톱 레이아웃도 충분히 쓸 만하다
export const DESKTOP_CHROME_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function userAgentFor(service: MediaService): string {
  return service.desktop ? DESKTOP_CHROME_UA : MOBILE_CHROME_UA;
}

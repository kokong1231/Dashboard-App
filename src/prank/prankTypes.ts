// ── 펫 장난 (더블 탭) ─────────────────────────────────────────────────────────
// 내 펫을 두 번 누르면 상대 대시보드로 건너가 장난을 치고 돌아온다.
// 장난 내용(어느 섹션에 무슨 짓을, 무슨 말을)은 Claude 가 매번 새로 짓고,
// 화면에는 아래 정해진 효과들의 조합으로만 그린다 — 어떤 답이 와도 안전하게 렌더링된다.
// main(ohs) 과 jin(kj) 두 앱이 같은 파일을 쓴다.

export type Who = 'ohs' | 'kj';

export type PrankKind =
  | 'flip' // 섹션을 거꾸로 뒤집기
  | 'tilt' // 비스듬히 기울이기
  | 'shake' // 덜덜 떨게 만들기
  | 'squish' // 납작하게 찌그러뜨리기
  | 'mirror' // 좌우 반전 (글자가 거울 글씨)
  | 'graffiti' // 큰 글씨 낙서
  | 'stickers' // 이모지 스티커 덕지덕지
  | 'flood' // 이모지가 바닥부터 차오름
  | 'tint' // 색 셀로판 씌우기
  | 'fog' // 김 서림
  | 'banner'; // 가짜 알림 배너

export const PRANK_KINDS: PrankKind[] = [
  'flip',
  'tilt',
  'shake',
  'squish',
  'mirror',
  'graffiti',
  'stickers',
  'flood',
  'tint',
  'fog',
  'banner',
];

/** 섹션 자체를 움직이는 효과 — 한 장난에 하나만 */
export const TRANSFORM_KINDS: PrankKind[] = ['flip', 'tilt', 'shake', 'squish', 'mirror'];

export const KIND_DESC: Record<PrankKind, string> = {
  flip: '섹션 전체를 위아래로 뒤집는다',
  tilt: '섹션을 비스듬히 기울여 놓는다',
  shake: '섹션이 계속 덜덜 떨게 만든다',
  squish: '섹션을 위아래로 납작하게 찌그러뜨린다',
  mirror: '섹션을 좌우 반전시켜 글자가 거울 글씨가 된다',
  graffiti: 'text 를 큰 글씨로 섹션 위에 낙서한다 (color 사용)',
  stickers: 'emoji 들을 섹션 곳곳에 스티커로 덕지덕지 붙인다',
  flood: 'emoji 가 섹션 바닥부터 수북하게 차오른다',
  tint: 'color 색 셀로판을 섹션 위에 씌운다',
  fog: '섹션에 뿌옇게 김을 서리게 하고 text 를 손가락 글씨로 남긴다',
  banner: 'text 로 가짜 알림 배너를 섹션 위쪽에 띄운다 (color 사용)',
};

export interface PrankEffect {
  kind: PrankKind;
  /** graffiti / fog / banner 에 쓰는 글자 */
  text: string;
  /** stickers / flood 에 쓰는 이모지 (1~4개) */
  emoji: string;
  /** #RRGGBB */
  color: string;
}

// ── Claude 가 직접 그리는 장면 ───────────────────────────────────────────────
// 정해진 효과를 고르는 대신, 기본 요소(이모지·글자·도형·도트 그림·팻말·말풍선·테이프)를
// 위치·크기·색·등장·반복 움직임으로 조합해 장면을 그리고, 섹션 자체도 원하는 대로 비튼다.
// 값은 전부 sanitizeScene 에서 범위로 잘라 쓰므로 어떤 답이 와도 안전하게 그려진다.

export type SceneKind = 'emoji' | 'text' | 'shape' | 'pixels' | 'sign' | 'bubble' | 'tape';
export type SceneShape =
  | 'circle'
  | 'square'
  | 'bar'
  | 'ring'
  | 'line'
  | 'triangle'
  | 'diamond'
  | 'pill'
  | 'cross'
  | 'star'
  | 'heart'
  | 'arc'
  | 'dots'
  | 'burst';
export type SceneEnter =
  | 'pop'
  | 'drop'
  | 'rise'
  | 'slide'
  | 'spin'
  | 'fade'
  | 'grow'
  | 'stamp'
  | 'zoom'
  | 'unfold'
  | 'swing'
  | 'type'
  | 'glitch'
  | 'bounce';
export type SceneLoop =
  | 'none'
  | 'float'
  | 'spin'
  | 'pulse'
  | 'sway'
  | 'bounce'
  | 'blink'
  | 'orbit'
  | 'jitter'
  | 'wave'
  | 'rainbow'
  | 'flip'
  | 'heartbeat'
  | 'drift'
  | 'fall'
  | 'bubble'
  | 'shimmer';
export type ScenePattern =
  | 'none'
  | 'stripes'
  | 'dots'
  | 'grid'
  | 'checker'
  | 'scanlines'
  | 'rays'
  | 'confetti';

export const SCENE_KINDS: SceneKind[] = [
  'emoji',
  'text',
  'shape',
  'pixels',
  'sign',
  'bubble',
  'tape',
];
export const SCENE_SHAPES: SceneShape[] = [
  'circle',
  'square',
  'bar',
  'ring',
  'line',
  'triangle',
  'diamond',
  'pill',
  'cross',
  'star',
  'heart',
  'arc',
  'dots',
  'burst',
];
export const SCENE_ENTERS: SceneEnter[] = [
  'pop',
  'drop',
  'rise',
  'slide',
  'spin',
  'fade',
  'grow',
  'stamp',
  'zoom',
  'unfold',
  'swing',
  'type',
  'glitch',
  'bounce',
];
export const SCENE_LOOPS: SceneLoop[] = [
  'none',
  'float',
  'spin',
  'pulse',
  'sway',
  'bounce',
  'blink',
  'orbit',
  'jitter',
  'wave',
  'rainbow',
  'flip',
  'heartbeat',
  'drift',
  'fall',
  'bubble',
  'shimmer',
];
export const SCENE_PATTERNS: ScenePattern[] = [
  'none',
  'stripes',
  'dots',
  'grid',
  'checker',
  'scanlines',
  'rays',
  'confetti',
];

export interface SceneLayer {
  kind: SceneKind;
  /** emoji: 이모지 1~3개 / text·sign·bubble·tape: 글자 / shape·pixels: 무시 */
  content: string;
  shape: SceneShape;
  /** pixels: 도트 그림 행들 (최대 16×16, '.' 투명, '1'~'6' = palette 색) */
  pixels: string[];
  /** pixels 의 색 (#RRGGBB, 최대 6개) */
  palette: string[];
  /** 섹션 안 위치 (0~1, 왼쪽 위 기준, 요소의 가운데) */
  x: number;
  y: number;
  /** 섹션의 짧은 변 대비 크기 (0.03~0.8) */
  size: number;
  color: string;
  /** 보조 색 — sign·tape·bubble 글자, ring 안쪽 등 */
  color2: string;
  opacity: number;
  /** 기울기 (deg) */
  rotate: number;
  /** 같은 요소를 몇 개 흩뿌릴지 (1~20) */
  count: number;
  /** 흩뿌리는 반경 (짧은 변 대비 0~1) */
  spread: number;
  enter: SceneEnter;
  loop: SceneLoop;
  /** 장난 진행 중 언제 나타날지 (0 처음 ~ 1 마지막) */
  delay: number;
}

export interface SceneTransform {
  rotate: number; // -180 ~ 180 deg
  rotateX: number; // -60 ~ 60 deg (3D 앞뒤로 젖히기)
  rotateY: number; // -60 ~ 60 deg (3D 좌우로 돌리기)
  scaleX: number; // -1.4 ~ 1.4 (음수 = 좌우 반전)
  scaleY: number; // -1.4 ~ 1.4 (음수 = 상하 반전)
  skewX: number; // -35 ~ 35 deg
  skewY: number; // -25 ~ 25 deg
  shiftX: number; // -0.3 ~ 0.3 (섹션 폭 대비)
  shiftY: number; // -0.3 ~ 0.3 (섹션 높이 대비)
  shake: number; // 0 ~ 1 덜덜
  wobble: number; // 0 ~ 1 흐느적
  breathe: number; // 0 ~ 1 숨 쉬듯 커졌다 작아짐
  flicker: number; // 0 ~ 1 고장 난 화면처럼 깜빡
  dim: number; // 0 ~ 0.85 원래 내용을 흐리게
}

export interface PrankScene {
  transform: SceneTransform;
  /** 섹션 위에 까는 셀로판 — 무늬를 넣을 수 있다 (opacity 0 이면 없음) */
  backdrop: { color: string; opacity: number; pattern: ScenePattern; color2: string };
  layers: SceneLayer[];
}

export const IDENTITY_TRANSFORM: SceneTransform = {
  rotate: 0,
  rotateX: 0,
  rotateY: 0,
  scaleX: 1,
  scaleY: 1,
  skewX: 0,
  skewY: 0,
  shiftX: 0,
  shiftY: 0,
  shake: 0,
  wobble: 0,
  breathe: 0,
  flicker: 0,
  dim: 0,
};

export interface PrankPlan {
  id: string;
  /** 장난친 쪽 */
  from: Who;
  /** 당한 쪽 */
  to: Who;
  title: string;
  /** 당하는 쪽 대시보드의 섹션 id */
  section: number;
  /** 정해진 효과 (예비 장난·예전 보관함 장난) — 장면이 있으면 비어 있을 수 있다 */
  effects: PrankEffect[];
  /** Claude 가 직접 조합한 장면 */
  scene?: PrankScene | null;
  /** 장난치는 동안 장난꾼 펫의 말 */
  prankLines: string[];
  /** 돌아와서 주인에게 하는 자랑 */
  brag: string;
  /** 무슨 장난을 쳤는지 한두 문장 보고 */
  report: string;
  /** 수습하는 동안 당한 펫의 말 */
  victimLines: string[];
  /** 수습 동작 이름 (예: '다시 뒤집는 중') */
  fixAction: string;
  /** claude = 새로 지음, library = 보관함에서 다시 씀, local = 기본 예비 장난 */
  source: 'claude' | 'library' | 'local';
  createdAt: string;
}

/** 대시보드 섹션 — rect 는 화면 대비 비율 (데모 미니맵용) */
export interface SectionInfo {
  id: number;
  name: string;
  desc: string;
  rect: { x: number; y: number; w: number; h: number };
}

const TOP = 0.09; // 헤더 아래
const H = 1 - TOP;

/** 두 대시보드의 섹션 구성 (GlitchView / SectionFx seed 와 같은 번호) */
export const DASH_SECTIONS: Record<Who, SectionInfo[]> = {
  ohs: [
    {
      id: 1,
      name: '날씨·미디어',
      desc: '왼쪽 위. 날씨 예보와 지금 보는 영상/음악 플레이어',
      rect: { x: 0, y: TOP, w: 0.25, h: H * 0.6 },
    },
    {
      id: 2,
      name: '캘린더',
      desc: '왼쪽 아래. 오늘 일정 달력',
      rect: { x: 0, y: TOP + H * 0.6, w: 0.25, h: H * 0.4 },
    },
    {
      id: 3,
      name: '노션·덱',
      desc: '가운데 위. 노션 할 일 보드와 맥 단축 버튼 덱',
      rect: { x: 0.25, y: TOP, w: 0.43, h: H * 0.5 },
    },
    {
      id: 4,
      name: '테크 브리프',
      desc: '가운데 아래. 3시간마다 Claude 가 요약하는 기술 뉴스 브리핑',
      rect: { x: 0.25, y: TOP + H * 0.5, w: 0.43, h: H * 0.5 },
    },
    {
      id: 5,
      name: '라이브 링크',
      desc: '오른쪽 위. 둘이 지금 보는 콘텐츠와 취향 궁합(크로스 매치)',
      rect: { x: 0.68, y: TOP, w: 0.32, h: H * 0.6 },
    },
    {
      id: 6,
      name: '시스템 모니터',
      desc: '오른쪽 아래. CPU·메모리·Claude 사용량 그래프',
      rect: { x: 0.68, y: TOP + H * 0.6, w: 0.32, h: H * 0.4 },
    },
  ],
  kj: [
    {
      id: 1,
      name: '날씨·미디어',
      desc: '왼쪽 위. 날씨와 지금 보는 영상/음악 플레이어',
      rect: { x: 0, y: TOP, w: 0.25, h: H * 0.6 },
    },
    {
      id: 2,
      name: '캘린더',
      desc: '왼쪽 아래. 일정 달력',
      rect: { x: 0, y: TOP + H * 0.6, w: 0.25, h: H * 0.4 },
    },
    {
      id: 3,
      name: '단축키 치트시트',
      desc: '가운데 전체. 프로그램별 키보드 단축키 키캡 목록',
      rect: { x: 0.25, y: TOP, w: 0.43, h: H },
    },
    {
      id: 4,
      name: '라이브 링크',
      desc: '오른쪽 위. 둘이 지금 보는 콘텐츠와 취향 궁합',
      rect: { x: 0.68, y: TOP, w: 0.32, h: H * 0.5 },
    },
    {
      id: 5,
      name: 'Claude 모니터',
      desc: '오른쪽 아래. Claude 사용량 모니터',
      rect: { x: 0.68, y: TOP + H * 0.5, w: 0.32, h: H * 0.5 },
    },
  ],
};

export const NAMES: Record<Who, string> = { ohs: 'ohs', kj: 'jin' };

export const PETS: Record<Who, string> = {
  ohs: '후드를 깊게 눌러쓴 홀로그램 해커 캐릭터. 네온 초록 눈, 노트북으로 고장 난 신호를 패치한다. 말투는 짧은 터미널 명령어/개발자 은어 섞인 반말',
  kj: '우주 헬멧을 쓴 몽글몽글한 보라색 도트 캐릭터 "몽글이". 꽃과 식물을 사랑하고 빗자루로 꽃잎을 청소한다. 말투는 귀엽고 ♪ ~ 같은 기호를 섞은 반말, 화나면 #@!$ 투덜',
};

/** 장난칠 때의 성향 — 장면의 소재·연출이 이 성향에서 나와야 한다 */
export const PRANK_STYLE: Record<Who, string> = {
  ohs: 'IT·해킹·컴퓨터·코딩 장난만 친다. 블루스크린, 버그 떼, 404, 깃 충돌, 무한 로딩, 가짜 바이러스 팝업, 매트릭스 코드비, 터미널 명령어, 방화벽, 도트 인베이더, 업데이트 진행바, 쿠키 동의 창 같은 소재. 글자는 영어 명령어·에러 메시지 톤도 좋다',
  kj: '꽃·식물·자연 장난만 친다. 덩굴이 뒤덮기, 꽃밭, 민들레 홀씨, 버섯 마을, 이끼, 나비·벌, 낙엽비, 소나기와 무지개, 벚꽃 폭풍, 반딧불 숲, 새싹 화분 같은 소재. 글자는 귀엽고 ♪ ~ 섞인 톤',
};

/** 당했을 때 수습하는 방식 — victimLines·fixAction 이 이 방식대로 */
export const FIX_STYLE: Record<Who, string> = {
  ohs: '노트북을 펴고 해킹하듯 복구한다: git revert, 롤백, 핫픽스 배포, 백신 검사, 디버깅, 캐시 삭제 같은 개발자식 수습',
  kj: '자연의 힘으로 정리한다: 꽃잎 빗자루질, 꽃바람으로 날려 보내기, 물뿌리개로 씻어내기, 나뭇잎으로 닦기, 새싹 심어 덮기 같은 수습',
};

// ── 정리 · 검증 ──────────────────────────────────────────────────────────────

const HEX = /^#[0-9a-fA-F]{6}$/;
const FALLBACK_COLORS = ['#FF4FA3', '#39FF14', '#FFD23F', '#4FC3FF', '#B26BFF'];

function cut(s: unknown, n: number): string {
  const t = typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '';
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

function lines(v: unknown, n: number, max: number, fallback: string[]): string[] {
  const arr = Array.isArray(v) ? v.map(x => cut(x, max)).filter(Boolean) : [];
  return (arr.length ? arr : fallback).slice(0, n);
}

/** 이모지만 남긴다 (글자·숫자·공백 제거) — 최대 4개 */
function emojis(s: unknown): string {
  const t = typeof s === 'string' ? s : '';
  // 영문·숫자·한글·공백만 걸러 낸다 (ZWJ·변형 선택자는 남겨 합성 이모지를 지킨다)
  const parts = Array.from(t).filter(
    ch => !/[A-Za-z0-9\s\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]/.test(ch),
  );
  return parts.slice(0, 8).join('') || '✨';
}

const num = (v: unknown, lo: number, hi: number, d: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d;
const oneOf = <T extends string>(v: unknown, list: T[], d: T): T =>
  list.includes(v as T) ? (v as T) : d;
const hex = (v: unknown, d: string) => (typeof v === 'string' && HEX.test(v) ? v : d);

/** 한 장면에 그리는 요소 수 상한 (흩뿌린 개수 포함) — 태블릿 성능 보호 */
export const SCENE_MAX_INSTANCES = 70;
const SCENE_MAX_LAYERS = 14;
/** 도트 그림은 하나가 무거워 따로 묶는다 */
const PIXELS_MAX_INSTANCES = 6;
const PIXELS_MAX = 16;

function cleanPixels(rows: unknown): string[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .slice(0, PIXELS_MAX)
    .map(r => (typeof r === 'string' ? r.slice(0, PIXELS_MAX).replace(/[^.1-6]/g, '.') : ''))
    .filter((r, i, all) => r.length > 0 || i < all.length - 1);
}

/** Claude 가 그린 장면을 그릴 수 있는 범위로 다듬는다 — 그릴 게 없으면 null */
export function sanitizeScene(raw: unknown): PrankScene | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PrankScene>;
  const t = (r.transform ?? {}) as Partial<SceneTransform>;
  const transform: SceneTransform = {
    rotate: num(t.rotate, -180, 180, 0),
    rotateX: num(t.rotateX, -60, 60, 0),
    rotateY: num(t.rotateY, -60, 60, 0),
    scaleX: num(t.scaleX, -1.4, 1.4, 1),
    scaleY: num(t.scaleY, -1.4, 1.4, 1),
    skewX: num(t.skewX, -35, 35, 0),
    skewY: num(t.skewY, -25, 25, 0),
    shiftX: num(t.shiftX, -0.3, 0.3, 0),
    shiftY: num(t.shiftY, -0.3, 0.3, 0),
    shake: num(t.shake, 0, 1, 0),
    wobble: num(t.wobble, 0, 1, 0),
    breathe: num(t.breathe, 0, 1, 0),
    flicker: num(t.flicker, 0, 1, 0),
    dim: num(t.dim, 0, 0.85, 0),
  };
  // 너무 납작해져 안 보이는 것만 막는다
  if (Math.abs(transform.scaleX) < 0.25) transform.scaleX = transform.scaleX < 0 ? -0.25 : 0.25;
  if (Math.abs(transform.scaleY) < 0.25) transform.scaleY = transform.scaleY < 0 ? -0.25 : 0.25;

  const b = (r.backdrop ?? {}) as Partial<PrankScene['backdrop']>;
  const backdrop = {
    color: hex(b.color, '#000000'),
    opacity: num(b.opacity, 0, 0.75, 0),
    pattern: oneOf(b.pattern, SCENE_PATTERNS, 'none'),
    color2: hex(b.color2, '#FFFFFF'),
  };

  let budget = SCENE_MAX_INSTANCES;
  let pixelBudget = PIXELS_MAX_INSTANCES;
  const layers: SceneLayer[] = [];
  for (const l of Array.isArray(r.layers) ? r.layers : []) {
    if (!l || typeof l !== 'object' || layers.length >= SCENE_MAX_LAYERS || budget <= 0) break;
    const kind = oneOf(l.kind, SCENE_KINDS, 'shape');
    const wordy = kind === 'text' || kind === 'sign' || kind === 'bubble' || kind === 'tape';
    const content =
      kind === 'emoji' ? emojis(l.content).slice(0, 12) : wordy ? cut(l.content, 16) : '';
    if (wordy && !content) continue;
    const pixels = kind === 'pixels' ? cleanPixels(l.pixels) : [];
    if (kind === 'pixels' && (pixels.length === 0 || pixelBudget <= 0)) continue;
    const palette = (Array.isArray(l.palette) ? l.palette : [])
      .slice(0, 6)
      .map((c, i) => hex(c, FALLBACK_COLORS[i % 5]));
    let count = Math.min(budget, Math.round(num(l.count, 1, 20, 1)));
    if (kind === 'pixels') {
      count = Math.min(count, pixelBudget);
      pixelBudget -= count;
    }
    budget -= count;
    layers.push({
      kind,
      content,
      shape: oneOf(l.shape, SCENE_SHAPES, 'circle'),
      pixels,
      palette,
      x: num(l.x, 0, 1, 0.5),
      y: num(l.y, 0, 1, 0.5),
      size: num(l.size, 0.03, 0.8, 0.15),
      color: hex(l.color, FALLBACK_COLORS[layers.length % 5]),
      color2: hex(l.color2, '#FFFFFF'),
      opacity: num(l.opacity, 0.15, 1, 1),
      rotate: num(l.rotate, -180, 180, 0),
      count,
      spread: num(l.spread, 0, 1, 0),
      enter: oneOf(l.enter, SCENE_ENTERS, 'pop'),
      loop: oneOf(l.loop, SCENE_LOOPS, 'none'),
      delay: num(l.delay, 0, 1, 0),
    });
  }

  const moved = (Object.keys(IDENTITY_TRANSFORM) as (keyof SceneTransform)[]).some(
    k => transform[k] !== IDENTITY_TRANSFORM[k],
  );
  if (layers.length === 0 && !moved && backdrop.opacity === 0) return null;
  return { transform, backdrop, layers };
}

/** Claude(또는 소켓)에서 온 날것의 계획을 화면에 그릴 수 있는 모양으로 다듬는다 */
export function sanitizePlan(
  raw: Partial<PrankPlan> | null | undefined,
  base: Pick<PrankPlan, 'id' | 'from' | 'to' | 'source'>,
): PrankPlan {
  const r = raw ?? {};
  const sections = DASH_SECTIONS[base.to];
  const section = sections.some(s => s.id === r.section) ? (r.section as number) : sections[0].id;

  let hasTransform = false;
  const effects: PrankEffect[] = [];
  for (const e of Array.isArray(r.effects) ? r.effects : []) {
    if (!e || !PRANK_KINDS.includes(e.kind)) continue;
    const isT = TRANSFORM_KINDS.includes(e.kind);
    if (isT && hasTransform) continue;
    if (effects.some(x => x.kind === e.kind)) continue;
    hasTransform = hasTransform || isT;
    effects.push({
      kind: e.kind,
      text: cut(e.text, e.kind === 'banner' ? 26 : 12) || '메롱',
      emoji: emojis(e.emoji),
      color: HEX.test(e.color ?? '') ? e.color : FALLBACK_COLORS[effects.length % 5],
    });
    if (effects.length >= 2) break;
  }
  const scene = sanitizeScene(r.scene);
  if (effects.length === 0 && !scene) {
    effects.push({ kind: 'stickers', text: '메롱', emoji: '🙃✨', color: FALLBACK_COLORS[0] });
  }

  return {
    ...base,
    title: cut(r.title, 18) || '기습 장난',
    section,
    effects,
    scene,
    prankLines: lines(r.prankLines, 3, 14, ['히히', '쉿…']),
    brag: cut(r.brag, 34) || '다녀왔어~ 히히',
    report: cut(r.report, 80) || '상대 대시보드에 몰래 장난을 치고 왔다.',
    victimLines: lines(r.victimLines, 3, 14, ['뭐야?!', '#@!$']),
    fixAction: cut(r.fixAction, 14) || '수습 중',
    createdAt: new Date().toISOString(),
  };
}

export function sectionName(who: Who, id: number): string {
  return DASH_SECTIONS[who].find(s => s.id === id)?.name ?? `섹션 ${id}`;
}

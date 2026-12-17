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

export interface PrankPlan {
  id: string;
  /** 장난친 쪽 */
  from: Who;
  /** 당한 쪽 */
  to: Who;
  title: string;
  /** 당하는 쪽 대시보드의 섹션 id */
  section: number;
  effects: PrankEffect[];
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
      desc: '가운데 아래. 매시간 Claude 가 요약하는 기술 뉴스 브리핑',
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
  kj: '우주 헬멧을 쓴 몽글몽글한 보라색 도트 캐릭터 "몽글이". 빗자루로 꽃잎을 청소한다. 말투는 귀엽고 ♪ ~ 같은 기호를 섞은 반말, 화나면 #@!$ 투덜',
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
  if (effects.length === 0) {
    effects.push({ kind: 'stickers', text: '메롱', emoji: '🙃✨', color: FALLBACK_COLORS[0] });
  }

  return {
    ...base,
    title: cut(r.title, 18) || '기습 장난',
    section,
    effects,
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

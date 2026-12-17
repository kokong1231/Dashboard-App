import Anthropic from '@anthropic-ai/sdk';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CLAUDE_API_KEY } from '@env';
import {
  DASH_SECTIONS,
  IDENTITY_TRANSFORM,
  NAMES,
  FIX_STYLE,
  PETS,
  PRANK_STYLE,
  PrankPlan,
  SCENE_ENTERS,
  SCENE_KINDS,
  SCENE_LOOPS,
  SCENE_PATTERNS,
  SCENE_SHAPES,
  Who,
  sanitizePlan,
} from './prankTypes';

// ── Claude 가 짓는 장난 ──────────────────────────────────────────────────────
// 실측(2026-12-17, 장면까지 직접 그리는 버전): 한 번 호출 ≈ 입력 3.4K + 출력 1.1~1.7K 토큰
// → 약 $0.035~0.052, 11~17초. 월 예산 $4 → 한 달 약 80번, 하루 최대 20번.
// 넘으면 보관함(지금까지 지은 장면) + 무작위로 조립하는 예비 장면으로 이어 간다.
// 아래 예산을 넘으면 Claude 를 부르지 않고 예비 장난(localPranks)으로 대신한다.

export const PRANK_MODEL = 'claude-opus-5-5';
export const hasPrankKey = !!CLAUDE_API_KEY;

/** 하루 최대 Claude 호출 수 (둘이 친 장난 합계) */
export const PRANK_DAILY_CALLS = 20;
/** 한 달 장난용 Claude 예산 (USD) — 다른 기능(브리프·라이브 링크)과 별개로 장난만의 상한 */
export const PRANK_MONTHLY_USD = 4;
/** 한 번 호출의 최악 비용 (max_tokens 를 다 쓴 경우) — 예산 확인에 쓴다 */
const MAX_TOKENS = 4000;
const WORST_CALL_USD = (4200 * 4 + MAX_TOKENS * 20) / 1e6;
// claude-opus-5-5 단가 ($ / 1M tokens)
const IN_USD = 4;
const OUT_USD = 20;

const BUDGET_KEY = 'prank.budget.v1';

interface Budget {
  month: string;
  usd: number;
  day: string;
  calls: number;
}

const ymd = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(
    2,
    '0',
  )}`;

async function loadBudget(): Promise<Budget> {
  const today = ymd();
  const month = today.slice(0, 7);
  let b: Budget = { month, usd: 0, day: today, calls: 0 };
  try {
    const raw = await AsyncStorage.getItem(BUDGET_KEY);
    if (raw) b = { ...b, ...(JSON.parse(raw) as Budget) };
  } catch {
    // 기록이 깨졌으면 새로 시작
  }
  if (b.month !== month) b = { ...b, month, usd: 0 };
  if (b.day !== today) b = { ...b, day: today, calls: 0 };
  return b;
}

export interface PrankBudgetState {
  ok: boolean;
  reason: string | null;
  usd: number;
  calls: number;
}

/** 지금 Claude 로 장난을 지어도 되는지 */
export async function prankBudget(): Promise<PrankBudgetState> {
  const b = await loadBudget();
  if (!hasPrankKey) return { ok: false, reason: 'NO_KEY', usd: b.usd, calls: b.calls };
  if (b.calls >= PRANK_DAILY_CALLS)
    return { ok: false, reason: 'DAILY_LIMIT', usd: b.usd, calls: b.calls };
  if (b.usd + WORST_CALL_USD > PRANK_MONTHLY_USD)
    return { ok: false, reason: 'MONTHLY_BUDGET', usd: b.usd, calls: b.calls };
  return { ok: true, reason: null, usd: b.usd, calls: b.calls };
}

async function spend(usd: number) {
  const b = await loadBudget();
  await AsyncStorage.setItem(
    BUDGET_KEY,
    JSON.stringify({ ...b, usd: b.usd + usd, calls: b.calls + 1 }),
  ).catch(() => {});
}

// ── Prompt ────────────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `너는 두 사람(ohs, jin)이 각자 태블릿에 띄워 두는 대시보드 앱 속 펫들의 "장난 작가 겸 무대 연출가"다.
한 펫이 상대 대시보드의 한 섹션으로 몰래 건너가 장난을 치고 돌아온다. 이번 장난 한 편의 대사와 화면 장면을 한국어로 짓는다.
매번 처음 보는 장난이어야 한다 — brief 의 muse(이번 연출 주제)를 반드시 장면의 중심 아이디어로 삼고, recentPranks 와 겹치는 소재·구도·움직임은 피한다.

펫의 개성이 가장 중요하다.
- 장난은 반드시 prankster.prankStyle 안에서 나온다. 해커 펫이 꽃을 심거나, 몽글이가 코드를 짜는 장난은 쓰지 않는다. 제목·장면의 소재·글자·색감·도트 그림이 모두 그 성향을 드러내야 한다.
- 당한 펫의 victimLines·fixAction 은 victim.fixStyle 대로 그 펫다운 수습이어야 한다 (해커는 개발자식 복구, 몽글이는 자연의 힘으로 정리).

화면(scene) — 섹션 하나가 캔버스다. 정해진 효과를 고르는 게 아니라 네가 직접 그림을 조합한다.
- transform: 섹션 내용물 자체를 비튼다. rotate(-180~180°), rotateX/rotateY(-60~60°, 3D 로 젖히거나 돌리기), scaleX/scaleY(-1.4~1.4, 음수 = 반전, 1 = 원래), skewX(-35~35°), skewY(-25~25°), shiftX/shiftY(-0.3~0.3 밀기), shake(덜덜), wobble(흐느적), breathe(숨쉬듯 커졌다 작아짐), flicker(고장 난 화면처럼 깜빡) 는 0~1, dim(0~0.85 원래 내용 흐리게). 안 쓰면 회전·기울기·밀기 0, scale 1, 나머지 0.
- backdrop: 섹션 위에 까는 셀로판. color·opacity(0~0.75)·pattern(none·stripes·dots·grid·checker·scanlines·rays·confetti)·color2(무늬 색). 안 쓰면 opacity 0.
- layers: 섹션 위에 그리는 요소 4~12개. x,y 는 0~1(왼쪽 위 0,0, 요소 가운데), size 는 섹션 짧은 변 대비(0.03 아주 작게 ~ 0.8 아주 크게).
  - kind
    - emoji: content 에 이모지 1~3개
    - text: 큰 낙서·가짜 문구 (content 16자 이내, color 글자색)
    - sign: 팻말·간판·가격표 (content 글자, color 판 색, color2 글자색)
    - bubble: 말풍선 — 섹션 속 위젯이 말하는 것처럼 (content 글자, color 풍선 색, color2 글자색)
    - tape: 붙인 테이프·경고 띠·"공사중" 띠 (content 글자, color 띠 색, color2 글자색, rotate 로 비스듬히)
    - shape: circle·square·bar(가로 막대)·ring(테두리 원)·line(가는 선)·triangle·diamond·pill·cross(X 표)·star·heart·arc(반원 호)·dots(점 세 개)·burst(만화 폭발) 중 하나 (color 칠, color2 보조색)
    - pixels: 직접 그리는 도트 그림 — pixels 는 같은 길이의 문자열 행 배열(최대 16×16), '.' 은 투명, '1'~'6' 은 palette 의 1~6번째 색(#RRGGBB). 작은 캐릭터·물건·글자 아이콘을 그릴 때 쓴다. 다른 kind 면 pixels·palette 는 빈 배열.
  - count(1~20)·spread(0~1): 같은 요소를 x,y 주변 spread 반경에 흩뿌린다 (비·눈·별·스티커 무더기). 흩뿌린 개수는 장면 전체 70개, 도트 그림은 6개 이내.
  - enter: pop·drop·rise·slide·spin·fade·grow·stamp(쾅)·zoom·unfold(펼쳐짐)·swing(매달려 흔들리며)·type(글자가 한 자씩)·glitch(지직)·bounce
  - loop: none·float·spin·pulse·sway·bounce·blink·orbit(빙글 공전)·jitter·wave(물결)·rainbow(색이 무지개로 변함)·flip(뒤집기 반복)·heartbeat·drift(옆으로 흘러감)·fall(계속 떨어짐, 비·눈에)·bubble(위로 떠오름)·shimmer(반짝)
  - delay(0~1): 장난을 치는 동안 언제 나타날지. 순서를 주면 이야기처럼 펼쳐진다.
  - rotate(°), opacity(0.15~1), color·color2(#RRGGBB). 쓰지 않는 필드도 그럴듯한 값으로 채운다.
- 요소를 겹쳐 그림을 만든다. 예) 원 3개로 눈사람, bar 여러 개로 가짜 로딩바·차트, ring+text 로 도장, burst+text 로 만화 효과음, sign 으로 '휴업' 팻말, tape 두 줄로 출입 금지, pixels 로 작은 유령·케이크.
- 섹션 내용과 엮은 장면일수록 좋다. 예) 날씨 섹션: rotateX 25 로 젖히고 ☃️ 를 fall 로 12개 + '7월 폭설 주의보' sign 을 swing. 단축키 섹션: scaleX -1 거울 반전 + tape '⌘+Z 금지'.

대사와 규칙
- 대사는 각 펫의 말투를 살린다. prankLines·victimLines 는 각 2~3개, 한 줄 12자 이내. brag 30자 이내, report 70자 이내(무엇을 어디에 어떻게 그렸는지), fixAction 은 '~하는 중' 꼴 12자 이내.
- 장난은 귀엽고 무해해야 한다. 데이터 삭제·해킹·개인정보·비하·위협 같은 표현은 쓰지 않는다.`;

/** 매번 다른 장난이 나오도록 호출마다 섞어 주는 연출 주제 (화풍 × 소재 × 비틀기) */
const MUSE_STYLES = [
  '8비트 레트로 게임',
  '그림책 크레용',
  '네온사인 간판',
  '공사 현장',
  '고장 난 자판기',
  '우주 정거장',
  '해저 수족관',
  '서커스 천막',
  '탐정 수사 현장',
  '편의점 신상 광고',
  '뉴스 속보 자막',
  '무협 영화 포스터',
  '빈티지 우표',
  '학교 칠판 낙서',
  '패스트푸드 메뉴판',
  '공항 출발 안내판',
  '박물관 전시',
  '일기예보 생방송',
  '포장마차',
  '마법학교',
  '로봇 공장',
  '해적선',
  '정글 탐험',
  '피크닉',
];
/** 소재는 장난치는 펫의 성향에서 — ohs 해커는 IT, jin 몽글이는 자연 */
const MUSE_MOTIFS: Record<Who, string[]> = {
  ohs: [
    '블루스크린',
    '버그 떼',
    '404 에러',
    '깃 머지 충돌',
    '무한 로딩바',
    '가짜 바이러스 팝업',
    '매트릭스 코드비',
    '터미널 명령어',
    '방화벽',
    '도트 인베이더',
    '강제 업데이트',
    '쿠키 동의 창',
    '캡차 인증',
    '고양이가 밟은 키보드',
    '서버 과열',
    '플로피 디스크',
    '세미콜론 실종',
    '무한 루프',
    '다크 모드 강제',
    '로봇 청소기 AI',
  ],
  kj: [
    '덩굴',
    '꽃밭',
    '민들레 홀씨',
    '버섯',
    '이끼',
    '나비',
    '꿀벌',
    '낙엽비',
    '소나기와 무지개',
    '벚꽃 폭풍',
    '반딧불',
    '새싹 화분',
    '해바라기',
    '선인장',
    '연꽃 연못',
    '도토리와 다람쥐',
    '네잎클로버',
    '튤립',
    '솔방울',
    '이슬방울',
  ],
};
const MUSE_TWISTS = [
  '섹션이 다른 세상으로 변신',
  '섹션 데이터가 엉뚱한 말을 함',
  '작은 것들이 떼로 점령',
  '섹션이 공사 중으로 봉쇄',
  '섹션이 잠들어 버림',
  '섹션이 가짜 광고판이 됨',
  '중력이 뒤집힘',
  '섹션이 녹아내림',
  '섹션이 파티를 엶',
  '섹션이 범죄 현장이 됨',
  '섹션이 다른 언어로 번역됨',
  '섹션이 시간 여행을 함',
];
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

const LAYER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'kind',
    'content',
    'shape',
    'pixels',
    'palette',
    'x',
    'y',
    'size',
    'color',
    'color2',
    'opacity',
    'rotate',
    'count',
    'spread',
    'enter',
    'loop',
    'delay',
  ],
  properties: {
    kind: { type: 'string', enum: SCENE_KINDS },
    content: { type: 'string' },
    shape: { type: 'string', enum: SCENE_SHAPES },
    pixels: { type: 'array', items: { type: 'string' } },
    palette: { type: 'array', items: { type: 'string' } },
    x: { type: 'number' },
    y: { type: 'number' },
    size: { type: 'number' },
    color: { type: 'string' },
    color2: { type: 'string' },
    opacity: { type: 'number' },
    rotate: { type: 'number' },
    count: { type: 'integer' },
    spread: { type: 'number' },
    enter: { type: 'string', enum: SCENE_ENTERS },
    loop: { type: 'string', enum: SCENE_LOOPS },
    delay: { type: 'number' },
  },
};

const TRANSFORM_KEYS = Object.keys(IDENTITY_TRANSFORM);

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'title',
    'section',
    'scene',
    'prankLines',
    'brag',
    'report',
    'victimLines',
    'fixAction',
  ],
  properties: {
    title: { type: 'string' },
    section: { type: 'integer' },
    scene: {
      type: 'object',
      additionalProperties: false,
      required: ['transform', 'backdrop', 'layers'],
      properties: {
        transform: {
          type: 'object',
          additionalProperties: false,
          required: TRANSFORM_KEYS,
          properties: Object.fromEntries(TRANSFORM_KEYS.map(k => [k, { type: 'number' }])),
        },
        backdrop: {
          type: 'object',
          additionalProperties: false,
          required: ['color', 'opacity', 'pattern', 'color2'],
          properties: {
            color: { type: 'string' },
            opacity: { type: 'number' },
            pattern: { type: 'string', enum: SCENE_PATTERNS },
            color2: { type: 'string' },
          },
        },
        layers: { type: 'array', items: LAYER_SCHEMA },
      },
    },
    prankLines: { type: 'array', items: { type: 'string' } },
    brag: { type: 'string' },
    report: { type: 'string' },
    victimLines: { type: 'array', items: { type: 'string' } },
    fixAction: { type: 'string' },
  },
};

const client = new Anthropic({
  apiKey: CLAUDE_API_KEY || 'missing',
  timeout: 28_000,
  maxRetries: 1,
});

export interface PrankUsage {
  at: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  costUsd: number;
}

/**
 * 장난 한 편을 짓는다. 예산이 없거나 실패하면 null — 부르는 쪽이 예비 장난을 쓴다.
 * @param recent 직전 장난 제목들 (반복 방지)
 */
export async function generatePrank(
  from: Who,
  to: Who,
  id: string,
  recent: string[],
): Promise<{ plan: PrankPlan; usage: PrankUsage } | null> {
  const budget = await prankBudget();
  if (!budget.ok) return null;

  const brief = {
    prankster: { name: NAMES[from], pet: PETS[from], prankStyle: PRANK_STYLE[from] },
    victim: { name: NAMES[to], pet: PETS[to], fixStyle: FIX_STYLE[to] },
    victimSections: DASH_SECTIONS[to].map(s => ({ id: s.id, name: s.name, desc: s.desc })),
    recentPranks: recent.slice(0, 8),
    // 이번 연출 주제 — 호출마다 무작위 (화풍 24 × 펫 소재 20 × 비틀기 12)
    muse: { style: pick(MUSE_STYLES), motif: pick(MUSE_MOTIFS[from]), twist: pick(MUSE_TWISTS) },
    // 섹션도 무작위로 권해 같은 곳만 당하지 않게
    suggestedSection: pick(DASH_SECTIONS[to]).id,
    hour: new Date().getHours(),
    // 같은 입력이라도 매번 다른 장난이 나오도록
    seed: Math.floor(Math.random() * 1e6),
  };

  const data = await client.beta.messages.create({
    model: PRANK_MODEL,
    max_tokens: MAX_TOKENS,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: {
      effort: 'low',
      format: { type: 'json_schema', schema: SCHEMA },
    },
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: JSON.stringify(brief) }],
  });

  const u = data.usage;
  const inputTokens = u.input_tokens + (u.cache_creation_input_tokens ?? 0);
  const cacheReadTokens = u.cache_read_input_tokens ?? 0;
  const costUsd =
    (inputTokens * IN_USD + cacheReadTokens * IN_USD * 0.1 + u.output_tokens * OUT_USD) / 1e6;
  await spend(costUsd);

  if (data.stop_reason === 'refusal' || data.stop_reason === 'max_tokens') return null;
  const text = data.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map(b => b.text)
    .join('');
  let raw: Partial<PrankPlan>;
  try {
    raw = JSON.parse(text) as Partial<PrankPlan>;
  } catch {
    return null;
  }

  return {
    plan: sanitizePlan(raw, { id, from, to, source: 'claude' }),
    usage: {
      at: new Date().toISOString(),
      model: data.model,
      inputTokens,
      outputTokens: u.output_tokens,
      cacheReadTokens,
      costUsd,
    },
  };
}

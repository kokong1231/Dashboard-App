import Anthropic from '@anthropic-ai/sdk';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CLAUDE_API_KEY } from '@env';
import {
  DASH_SECTIONS,
  KIND_DESC,
  NAMES,
  PETS,
  PRANK_KINDS,
  PrankPlan,
  Who,
  sanitizePlan,
} from './prankTypes';

// ── Claude 가 짓는 장난 ──────────────────────────────────────────────────────
// 실측(2026-12-17): 한 번 호출 ≈ 입력 2.1K + 출력 0.3~0.4K 토큰 → 약 $0.015, 4~5초.
// 월 예산 $2 → 한 달 약 130번, 하루 최대 20번.
// 아래 예산을 넘으면 Claude 를 부르지 않고 예비 장난(localPranks)으로 대신한다.

export const PRANK_MODEL = 'claude-opus-5-5';
export const hasPrankKey = !!CLAUDE_API_KEY;

/** 하루 최대 Claude 호출 수 (둘이 친 장난 합계) */
export const PRANK_DAILY_CALLS = 20;
/** 한 달 장난용 Claude 예산 (USD) — 다른 기능(브리프·라이브 링크)과 별개로 장난만의 상한 */
export const PRANK_MONTHLY_USD = 2;
/** 한 번 호출의 최악 비용 (max_tokens 를 다 쓴 경우) — 예산 확인에 쓴다 */
const WORST_CALL_USD = (2600 * 4 + 1200 * 20) / 1e6;
const MAX_TOKENS = 1200;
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

const SYSTEM_PROMPT = `너는 두 사람(ohs, jin)이 각자 태블릿에 띄워 두는 대시보드 앱 속 펫들의 "장난 작가"다.
한 펫이 상대 대시보드로 몰래 건너가 장난을 치고 돌아온다. 이번 장난 한 편을 한국어로 짓는다.

규칙
- 화면은 정해진 효과(kind)의 조합으로만 그려진다. effects 는 1~2개. flip/tilt/shake/squish/mirror 중에서는 최대 1개.
- 효과 목록:
${PRANK_KINDS.map(k => `  - ${k}: ${KIND_DESC[k]}`).join('\n')}
- 쓰지 않는 필드도 채운다: text 는 짧게(낙서·김서림 12자, 배너 26자 이내), emoji 는 이모지 1~4개, color 는 #RRGGBB.
- 섹션의 실제 내용(날씨, 단축키, 일정 등)에 맞춘 장난일수록 좋다. 예: 날씨 섹션에 "☃️ 7월 폭설" 배너, 단축키 섹션을 거울 반전.
- 직전 장난들과 겹치지 않게 매번 다른 섹션·효과·아이디어를 고른다.
- 대사는 각 펫의 말투를 살린다. prankLines·victimLines 는 각 2~3개, 한 줄 12자 이내. brag 30자 이내, report 70자 이내(무엇을 어디에 했는지), fixAction 은 '~하는 중' 꼴 12자 이내.
- 장난은 귀엽고 무해해야 한다. 데이터 삭제·해킹·개인정보·비하·위협 같은 표현은 쓰지 않는다.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'title',
    'section',
    'effects',
    'prankLines',
    'brag',
    'report',
    'victimLines',
    'fixAction',
  ],
  properties: {
    title: { type: 'string' },
    section: { type: 'integer' },
    effects: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'text', 'emoji', 'color'],
        properties: {
          kind: { type: 'string', enum: PRANK_KINDS },
          text: { type: 'string' },
          emoji: { type: 'string' },
          color: { type: 'string' },
        },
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
  timeout: 25_000,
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
    prankster: { name: NAMES[from], pet: PETS[from] },
    victim: { name: NAMES[to], pet: PETS[to] },
    victimSections: DASH_SECTIONS[to].map(s => ({ id: s.id, name: s.name, desc: s.desc })),
    recentPranks: recent.slice(0, 6),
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

import Anthropic from '@anthropic-ai/sdk';
import { CLAUDE_API_KEY } from '@env';
import { getMediaService } from '@/constants/mediaServices';
import type { MediaLogEntry, NowPlaying } from '@/store/useMediaStore';
import { compactLog, computeStats } from '@/utils/mediaStats';

export const INSIGHT_MODEL = 'claude-opus-5-5';

export const hasClaudeKey = !!CLAUDE_API_KEY;

const client = new Anthropic({
  apiKey: CLAUDE_API_KEY || 'missing',
  timeout: 3 * 60 * 1000,
  maxRetries: 1,
});

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PersonInsight {
  who: string;
  /** 성향을 압축한 별명 같은 타이틀 */
  title: string;
  tagline: string;
  traits: string[];
  /** 지금 보거나 듣는 콘텐츠에 대한 짧은 소개 ('' = 재생 중 아님) */
  nowNote: string;
}

export interface MediaInsight {
  headline: string;
  people: PersonInsight[];
  together: string;
  generatedAt: string;
  /** 분석을 시작한 시각 — 이 시각 이전의 미디어 변경까지 반영된 분석이다 */
  startedAt?: string;
  /** 분석에 쓴 데이터 지문 — 같으면 다시 분석하지 않는다 */
  signature: string;
  model: string;
}

export interface PersonInput {
  who: string;
  name: string;
  now: NowPlaying | null;
  log: MediaLogEntry[];
}

// ── Prompt ────────────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `너는 두 사람이 함께 쓰는 대시보드의 "미디어 라이브 링크" 해설자다.
각자 지금 보고/듣고 있는 콘텐츠와 최근 7일 시청·청취 기록을 받아 한국어로 분석한다.

- nowNote: 지금 재생 중인 콘텐츠가 무엇인지(장르, 분위기, 어떤 작품/아티스트인지) 1~2문장으로 소개. 확실히 아는 작품이 아니면 제목에서 읽히는 정도만 말하고 지어내지 않는다. 재생 중이 아니면 빈 문자열.
- title: 그 사람의 시청·청취 성향을 압축한 재치 있는 타이틀(4~14자). 예: "심야 스릴러 정주행러", "출근길 시티팝 수집가". 기록이 거의 없으면 "탐색 중인 신입 관객"처럼 가볍게.
- tagline: 타이틀의 근거를 1문장(40자 이내)으로.
- traits: 성향 키워드 3개(각 2~8자). 예: "몰아보기", "OST 덕후", "장르 편식".
- together: 두 사람의 취향 공통점/차이, 같이 보거나 들으면 좋을 것 한 가지를 1~2문장으로.
- headline: 지금 두 사람의 상태를 한 줄(30자 이내)로.
- 데이터에 없는 사실(시청 시간, 작품 내용)을 단정하지 않는다. 다정하고 위트 있게, 비꼬지 않는다.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'people', 'together'],
  properties: {
    headline: { type: 'string' },
    together: { type: 'string' },
    people: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['who', 'title', 'tagline', 'traits', 'nowNote'],
        properties: {
          who: { type: 'string' },
          title: { type: 'string' },
          tagline: { type: 'string' },
          traits: { type: 'array', items: { type: 'string' } },
          nowNote: { type: 'string' },
        },
      },
    },
  },
};

function describePerson(p: PersonInput) {
  const stats = computeStats(p.log);
  return {
    who: p.who,
    name: p.name,
    nowPlaying:
      p.now && p.now.playing
        ? {
            service: getMediaService(p.now.serviceId)?.name ?? p.now.serviceId,
            title: p.now.title || '(제목 미상)',
            artist: p.now.artist || undefined,
          }
        : null,
    last7days: {
      totalMinutes: Math.round(stats.totalSeconds / 60),
      videoMinutes: Math.round(stats.videoSeconds / 60),
      musicMinutes: Math.round(stats.musicSeconds / 60),
      byService: stats.services.map(s => ({
        service: getMediaService(s.serviceId)?.name ?? s.serviceId,
        minutes: Math.round(s.seconds / 60),
      })),
    },
    recent: compactLog(p.log),
  };
}

/** 분석 입력이 의미 있게 바뀌었는지 판단하는 지문 */
export function insightSignature(people: PersonInput[]): string {
  return people
    .map(p => {
      const mins = Math.round(p.log.reduce((s, e) => s + e.seconds, 0) / 300); // 5분 단위
      const now = p.now?.playing ? `${p.now.serviceId}:${p.now.title}` : '-';
      return `${p.who}:${mins}:${now}`;
    })
    .join('|');
}

// ── Generate ──────────────────────────────────────────────────────────────────

export interface GeneratedInsight {
  insight: MediaInsight;
  usage: {
    at: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
  };
}

export async function generateMediaInsight(people: PersonInput[]): Promise<GeneratedInsight> {
  if (!CLAUDE_API_KEY) throw new Error('CLAUDE_API_KEY MISSING');

  // 정책 거절 시 서버 측 폴백 모델로 자동 재시도 (fallbacks: 'default')
  const data = await client.beta.messages.create({
    model: INSIGHT_MODEL,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: {
      effort: 'low',
      format: { type: 'json_schema', schema: SCHEMA },
    },
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content: `현재 시각: ${new Date().toISOString()}\n${JSON.stringify(
          people.map(describePerson),
          null,
          1,
        )}`,
      },
    ],
  });

  if (data.stop_reason === 'refusal') throw new Error('CLAUDE REFUSED');
  if (data.stop_reason === 'max_tokens') throw new Error('OUTPUT TRUNCATED');

  const text = data.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map(b => b.text)
    .join('');
  const parsed = JSON.parse(text) as Omit<MediaInsight, 'generatedAt' | 'signature' | 'model'>;

  return {
    insight: {
      ...parsed,
      generatedAt: new Date().toISOString(),
      signature: insightSignature(people),
      model: data.model,
    },
    usage: {
      at: new Date().toISOString(),
      model: data.model,
      inputTokens: data.usage.input_tokens + (data.usage.cache_creation_input_tokens ?? 0),
      outputTokens: data.usage.output_tokens,
      cacheReadTokens: data.usage.cache_read_input_tokens ?? 0,
    },
  };
}

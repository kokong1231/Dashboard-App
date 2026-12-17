import { logClaudeApiUsage } from './notionApi';
import { useClaudeStore } from '@/store/useClaudeStore';
import type { GeneratedInsight } from './mediaInsightApi';
import type { ClaudeApiUsageRecord } from '@/types';

// claude-opus-5-5 단가 ($ / 1M tokens)
const INPUT = 4;
const OUTPUT = 20;

/** 미디어 분석 호출도 Claude 사용량 모니터(Notion 로그)에 남긴다 */
export function onInsightUsage(u: GeneratedInsight['usage']) {
  const rec: ClaudeApiUsageRecord = {
    ...u,
    costUsd:
      (u.inputTokens * INPUT + u.cacheReadTokens * INPUT * 0.1 + u.outputTokens * OUTPUT) / 1e6,
    rateLimit: {
      tokensRemaining: null,
      tokensLimit: null,
      requestsRemaining: null,
      requestsLimit: null,
      reset: null,
    },
  };
  logClaudeApiUsage(rec, 'MEDIA::INSIGHT')
    .catch(() => {})
    .finally(() => useClaudeStore.getState().fetchApiUsage(rec));
}

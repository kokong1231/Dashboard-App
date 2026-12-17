import { logClaudeApiUsage } from '@/api/notionApi';
import { useClaudeStore } from '@/store/useClaudeStore';
import type { ClaudeApiUsageRecord } from '@/types';
import type { PrankUsage } from './prankApi';

/** 장난 생성 호출도 Claude 사용량 모니터(Notion 로그)에 남긴다 */
export function onPrankUsage(u: PrankUsage) {
  const rec: ClaudeApiUsageRecord = {
    ...u,
    rateLimit: {
      tokensRemaining: null,
      tokensLimit: null,
      requestsRemaining: null,
      requestsLimit: null,
      reset: null,
    },
  };
  logClaudeApiUsage(rec, 'PET::PRANK')
    .catch(() => {})
    .finally(() => useClaudeStore.getState().fetchApiUsage(rec));
}

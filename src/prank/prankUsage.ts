import type { PrankUsage } from './prankApi';

/** jin 앱은 Claude 키가 없어 장난을 직접 짓지 않는다 — 사용량 기록은 ohs 쪽에서 남긴다 */
export function onPrankUsage(_u: PrankUsage) {}

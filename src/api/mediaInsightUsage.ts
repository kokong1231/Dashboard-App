import type { GeneratedInsight } from './mediaInsightApi';

/** jin 브랜치는 API 사용량 로그를 따로 남기지 않는다 */
export function onInsightUsage(_u: GeneratedInsight['usage']) {}

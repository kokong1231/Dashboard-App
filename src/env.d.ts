declare module '@env' {
  export const CLAUDE_NOTION_API_KEY: string;
  /** 선택: 있으면 이 기기에서도 미디어 성향 분석을 직접 실행한다 */
  export const CLAUDE_API_KEY: string | undefined;
}

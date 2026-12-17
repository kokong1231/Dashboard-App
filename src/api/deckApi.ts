import { createApiClient } from './client';
import { DeckPayload, DeckStatus } from '@/utils/deck';

export function createDeckApi(host: string, token?: string) {
  const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
  const client = createApiClient(`http://${host}`, headers);
  client.defaults.timeout = 3000;

  return {
    async pair(code: string, deviceName: string): Promise<string> {
      const res = await client.post<{ token: string }>('/api/pair', { code, deviceName });
      return res.data.token;
    },
    async deck(): Promise<DeckPayload> {
      return (await client.get<DeckPayload>('/api/deck')).data;
    },
    async status(): Promise<DeckStatus> {
      return (await client.get<DeckStatus>('/api/status')).data;
    },
    async run(id: string): Promise<{ ok: boolean; error?: string }> {
      const res = await client.post<{ ok: boolean; error?: string }>(
        `/api/buttons/${encodeURIComponent(id)}/run`,
        undefined,
        { validateStatus: s => s === 200 || s === 404, timeout: 8000 },
      );
      return res.data;
    },
    /** Mac 에서 에이전트 설정 페이지를 띄운다 */
    async openSettings(): Promise<{ ok: boolean; error?: string }> {
      const res = await client.post<{ ok: boolean; error?: string }>(
        '/api/open-settings',
        undefined,
        { timeout: 8000 },
      );
      return res.data;
    },
    iconSource(id: string, version?: string): { uri: string; headers: Record<string, string> } {
      return {
        uri: `http://${host}/api/icons/${encodeURIComponent(id)}.png${
          version ? `?v=${encodeURIComponent(version)}` : ''
        }`,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      };
    },
  };
}

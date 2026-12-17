import { create } from 'zustand';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import DeviceInfo from 'react-native-device-info';
import { createDeckApi } from '@/api/deckApi';
import {
  DeckConn,
  DeckPayload,
  isValidCode,
  nextConnOnError,
  normalizeHost,
  shouldRefetchDeck,
} from '@/utils/deck';

const HOST_KEY = 'deck.host';
const TOKEN_KEY = 'deck.token';
const POLL_MS = 3000;

const MSG_OFFLINE = 'Mac 에 연결할 수 없습니다';

interface DeckState {
  host: string | null;
  token: string | null;
  deck: DeckPayload | null;
  running: string[];
  accessibility: boolean;
  conn: DeckConn;
  lastError: string | null;

  init: () => Promise<void>;
  pair: (hostInput: string, code: string) => Promise<{ ok: boolean; error?: string }>;
  setHost: (hostInput: string) => Promise<boolean>;
  run: (id: string) => Promise<{ ok: boolean; error?: string }>;
  unpair: () => Promise<void>;
  /** 다음 주기를 기다리지 않고 상태를 한 번 바로 확인한다 (RETRY 용) */
  refresh: () => void;
  /** Mac 에서 에이전트 설정 페이지를 띄운다 */
  openSettings: () => Promise<{ ok: boolean; error?: string }>;
}

let timer: ReturnType<typeof setInterval> | null = null;
let appStateSub: { remove: () => void } | null = null;
// 폴링 세대: 정지/재시작마다 올라가며, 이전 세대의 응답은 버린다
let gen = 0;
let inFlightGen = -1;
let initStarted = false;

function pairErrorMessage(err: unknown): string {
  const e = err as { response?: { status?: number; data?: { error?: string } } } | null;
  const code = e?.response?.data?.error;
  if (e?.response?.status === 401 || code === 'bad_code') return '코드가 맞지 않습니다';
  if (e?.response?.status === 429 || code === 'locked') return '잠시 후 다시 시도하세요 (1분)';
  return MSG_OFFLINE;
}

export const useDeckStore = create<DeckState>((set, get) => {
  const stopPolling = () => {
    gen += 1;
    if (timer) clearInterval(timer);
    timer = null;
  };

  const poll = async () => {
    const { host, token } = get();
    const g = gen;
    if (!host || !token || inFlightGen === g) return;
    inFlightGen = g;
    try {
      const api = createDeckApi(host, token);
      const status = await api.status();
      // 폴링 중 짝맺음이 해제/변경됐으면 결과를 버린다
      if (g !== gen) return;
      set({ running: status.running, accessibility: status.accessibility, conn: 'online' });
      if (shouldRefetchDeck(get().deck?.version ?? null, status)) {
        const deck = await api.deck();
        if (g === gen) set({ deck });
      }
    } catch (err) {
      if (g !== gen) return;
      if (nextConnOnError(err) === 'unpaired') {
        AsyncStorage.removeItem(TOKEN_KEY).catch(() => {});
        stopPolling();
        set({ token: null, deck: null, running: [], conn: 'unpaired' });
      } else {
        set({ conn: 'offline' });
      }
    } finally {
      if (inFlightGen === g) inFlightGen = -1;
    }
  };

  const startPolling = () => {
    if (timer || !get().token || AppState.currentState !== 'active') return;
    poll();
    timer = setInterval(poll, POLL_MS);
  };

  const ensureAppStateListener = () => {
    if (appStateSub) return;
    appStateSub = AppState.addEventListener('change', st => {
      if (st === 'active') startPolling();
      else stopPolling();
    });
  };

  return {
    host: null,
    token: null,
    deck: null,
    running: [],
    accessibility: true,
    conn: 'unpaired',
    lastError: null,

    init: async () => {
      if (initStarted) return;
      initStarted = true;
      ensureAppStateListener();
      try {
        const [host, token] = await Promise.all([
          AsyncStorage.getItem(HOST_KEY),
          AsyncStorage.getItem(TOKEN_KEY),
        ]);
        // 읽는 동안 pair/setHost 가 상태를 채웠으면 덮어쓰지 않는다
        if (get().host || get().token) return;
        set({ host, token });
        if (host && token) {
          set({ conn: 'connecting' });
          startPolling();
        }
      } catch {
        // 저장소 읽기 실패 시 미연결 상태로 둔다
      }
    },

    pair: async (hostInput, code) => {
      const host = normalizeHost(hostInput);
      if (!host) return { ok: false, error: '주소 형식이 올바르지 않습니다' };
      if (!isValidCode(code)) return { ok: false, error: '4자리 숫자를 입력하세요' };
      try {
        const token = await createDeckApi(host).pair(code, DeviceInfo.getDeviceNameSync());
        stopPolling();
        await Promise.all([
          AsyncStorage.setItem(HOST_KEY, host),
          AsyncStorage.setItem(TOKEN_KEY, token),
        ]).catch(() => {});
        set({ host, token, deck: null, running: [], conn: 'connecting', lastError: null });
        ensureAppStateListener();
        startPolling();
        return { ok: true };
      } catch (err) {
        const error = pairErrorMessage(err);
        set({ lastError: error });
        return { ok: false, error };
      }
    },

    setHost: async hostInput => {
      const host = normalizeHost(hostInput);
      if (!host) return false;
      stopPolling();
      AsyncStorage.setItem(HOST_KEY, host).catch(() => {});
      set({ host, conn: get().token ? 'connecting' : 'unpaired' });
      startPolling();
      return true;
    },

    run: async id => {
      const { host, token } = get();
      if (!host || !token) return { ok: false, error: MSG_OFFLINE };
      const api = createDeckApi(host, token);
      let result: { ok: boolean; error?: string };
      try {
        result = await api.run(id);
      } catch (err) {
        if (nextConnOnError(err) === 'unpaired') {
          // 다음 폴링에서 401 을 처리하므로 여기서는 메시지만 돌려준다
          return { ok: false, error: '다시 짝맺음이 필요합니다' };
        }
        return { ok: false, error: MSG_OFFLINE };
      }
      if (!result.ok) {
        // 서버 쪽 설정이 바뀌었을 수 있으니 덱을 다시 받아온다
        api
          .deck()
          .then(deck => {
            if (get().token === token) set({ deck });
          })
          .catch(() => {});
      }
      return result;
    },

    openSettings: async () => {
      const { host, token } = get();
      if (!host || !token) return { ok: false, error: MSG_OFFLINE };
      try {
        return await createDeckApi(host, token).openSettings();
      } catch (err) {
        return {
          ok: false,
          error: nextConnOnError(err) === 'unpaired' ? '다시 짝맺음이 필요합니다' : MSG_OFFLINE,
        };
      }
    },

    refresh: () => {
      if (get().token) poll();
    },

    unpair: async () => {
      stopPolling();
      await Promise.all([
        AsyncStorage.removeItem(HOST_KEY),
        AsyncStorage.removeItem(TOKEN_KEY),
      ]).catch(() => {});
      set({
        host: null,
        token: null,
        deck: null,
        running: [],
        conn: 'unpaired',
        lastError: null,
      });
    },
  };
});

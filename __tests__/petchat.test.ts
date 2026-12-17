/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */
// 폰 펫 채팅 — 데스크톱 펫과의 규약(접속 판정 · outbox · 기록 · 방문 연출)

jest.mock('@react-native-async-storage/async-storage', () => {
  const mem: Record<string, string> = {};
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (k: string) => mem[k] ?? null),
      setItem: jest.fn(async (k: string, v: string) => {
        mem[k] = v;
      }),
    },
  };
});

type Handler = (...args: any[]) => void;
interface FakeSocket {
  connected: boolean;
  emitted: any[];
  fire: (ev: string, ...args: any[]) => void;
}
jest.mock('socket.io-client', () => {
  const created: any[] = [];
  class MockSocket {
    connected = false;
    handlers: Record<string, Handler[]> = {};
    emitted: any[] = [];
    on(ev: string, fn: Handler) {
      (this.handlers[ev] ||= []).push(fn);
      return this;
    }
    off() {
      this.handlers = {};
    }
    emit(_ev: string, payload: any) {
      this.emitted.push(payload);
    }
    connect() {}
    disconnect() {
      this.connected = false;
    }
    fire(ev: string, ...args: any[]) {
      (this.handlers[ev] || []).forEach(fn => fn(...args));
    }
  }
  return {
    created,
    io: () => {
      const s = new MockSocket();
      created.push(s);
      return s;
    },
  };
});
const sockets: FakeSocket[] = require('socket.io-client').created;

import {
  PARTNER_OFFLINE_AFTER_MS,
  PARTNER_WEAK_AFTER_MS,
  classifyPartner,
} from '../src/petchat/presence';
import { RESEND_AFTER_MS, dueItems, useOutboxStore, wirePayload } from '../src/petchat/outbox';
import { forStorage, mergeEntries, useHistoryStore } from '../src/petchat/history';
import { usePetLink } from '../src/petchat/petLink';
import { WALK_MS, __resetVisitForTest, useVisitStore } from '../src/petchat/visit';

describe('classifyPartner', () => {
  const base = { connectedAt: 0, bye: null, reportedWeak: false };
  it('is unknown while we are not connected', () => {
    expect(classifyPartner({ ...base, now: 10, connectedAt: null, lastSeen: 5 }).state).toBe(
      'unknown',
    );
  });
  it('goes online → weak → offline with silence', () => {
    expect(classifyPartner({ ...base, now: 1000, lastSeen: 900 }).state).toBe('online');
    expect(
      classifyPartner({ ...base, now: PARTNER_WEAK_AFTER_MS + 2000, lastSeen: 1000 }).state,
    ).toBe('weak');
    expect(
      classifyPartner({ ...base, now: PARTNER_OFFLINE_AFTER_MS + 2000, lastSeen: 1000 }),
    ).toEqual({ state: 'offline', reason: 'timeout' });
  });
  it('honours a bye until the partner speaks again', () => {
    const bye = { reason: 'quit' as const, at: 500 };
    expect(classifyPartner({ ...base, now: 600, lastSeen: 400, bye })).toEqual({
      state: 'offline',
      reason: 'quit',
    });
    expect(classifyPartner({ ...base, now: 800, lastSeen: 700, bye }).state).toBe('online');
  });
});

describe('outbox', () => {
  it('holds items while the pet is walking and re-sends after the interval', () => {
    const now = 100_000;
    const items = [
      { id: 'a', text: 'a', createdAt: now },
      { id: 'b', text: 'b', createdAt: now, holdUntil: now + 5000 },
      { id: 'c', text: 'c', createdAt: now, lastSentAt: now - 1000 },
      { id: 'd', text: 'd', createdAt: now, lastSentAt: now - RESEND_AFTER_MS },
    ];
    expect(dueItems(items, now).map(i => i.id)).toEqual(['a', 'd']);
    expect(dueItems(items, now + 5000).map(i => i.id)).toEqual(['a', 'b', 'd']);
  });
  it('reports the sender-side delay', () => {
    expect(wirePayload({ id: 'x', text: 't', createdAt: 1000 }, 61_000)).toEqual({
      id: 'x',
      text: 't',
      createdAt: 1000,
      delayMs: 60_000,
    });
  });
});

describe('history', () => {
  it('merges by time and drops duplicate ids', () => {
    const a = { id: '1', who: 'KJ', text: 'a', timestamp: 10 };
    const b = { id: '2', who: 'JH', text: 'b', timestamp: 5 };
    const merged = mergeEntries([a], [b, { ...a, text: 'dup' }]);
    expect(merged.map(e => e.id)).toEqual(['2', '1']);
    expect(merged[1].text).toBe('a');
  });
  it('keeps only the newest images when saving', () => {
    const list = Array.from({ length: 20 }, (_, i) => ({
      id: String(i),
      who: 'KJ',
      text: '',
      timestamp: i,
      imageUrl: 'data:image/png;base64,AA',
    }));
    const saved = forStorage(list);
    expect(saved.filter(e => e.imageUrl).length).toBe(12);
    expect(saved[0].imageDropped).toBe(true);
    expect(saved[19].imageUrl).toBeDefined();
  });
});

describe('pet link + visit (wire protocol)', () => {
  let sock: FakeSocket;
  const fromJin = (eventType: string, data: any) =>
    sock.fire('message', { key: 'broadcast', who: 'KJ', eventType, data });
  const sent = (eventType: string) => sock.emitted.filter(m => m.eventType === eventType);

  beforeAll(() => {
    jest.useFakeTimers();
    usePetLink.getState().start();
    sock = sockets[sockets.length - 1];
    sock.connected = true;
    sock.fire('connect');
  });
  afterAll(() => {
    usePetLink.getState().stop();
    jest.useRealTimers();
  });
  beforeEach(() => {
    sock.emitted = [];
    __resetVisitForTest();
  });

  it('announces itself as JH with ack support on connect', () => {
    usePetLink.getState().stop();
    usePetLink.getState().start();
    sock = sockets[sockets.length - 1];
    sock.connected = true;
    sock.fire('connect');
    const ping = sent('presence-ping')[0];
    expect(ping).toMatchObject({ key: 'broadcast', who: 'JH', data: { ack: true } });
  });

  it('acks every chat from jin, shows it once, and answers pings', () => {
    fromJin('presence-ping', { seq: 3, ts: 42, ack: true });
    expect(sent('presence-pong')[0].data).toEqual({ seq: 3, ts: 42 });

    fromJin('chat-message', { id: 'KJ-1', text: '안녕', delayMs: 0 });
    fromJin('chat-message', { id: 'KJ-1', text: '안녕', delayMs: 10_000 });
    expect(sent('chat-ack').map(m => m.data.ids[0])).toEqual(['KJ-1', 'KJ-1']);
    const hist = useHistoryStore.getState().entries.filter(e => e.id === 'KJ-1');
    expect(hist).toHaveLength(1);
    expect(useVisitStore.getState().partnerBubble?.text).toBe('안녕');
  });

  it('marks messages written while apart as late, at their original time', () => {
    const before = Date.now();
    fromJin('chat-message', { id: 'KJ-late', text: '어디야', delayMs: 120_000 });
    const e = useHistoryStore.getState().entries.find(x => x.id === 'KJ-late')!;
    expect(e.late).toBe(true);
    expect(e.timestamp).toBeLessThanOrEqual(before - 119_000);
  });

  it('walks over first, sends on arrival, then plays and touches jin’s pet', () => {
    fromJin('presence-ping', { seq: 1, ts: 1, ack: true });
    useVisitStore.getState().say('밥 먹었어?');
    expect(useVisitStore.getState().phase).toBe('going');
    jest.advanceTimersByTime(WALK_MS - 100); // flush ticks while walking
    expect(sent('chat-message')).toHaveLength(0);

    jest.advanceTimersByTime(100);
    expect(useVisitStore.getState().phase).toBe('there');
    const msgs = sent('chat-message');
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({ who: 'JH', data: { text: '밥 먹었어?' } });
    expect(useVisitStore.getState().selfBubble?.text).toBe('밥 먹었어?');

    // 말풍선이 끝나면 놀면서 jin 펫을 터치
    jest.advanceTimersByTime(3_000);
    expect(useVisitStore.getState().gesture).not.toBeNull();
    expect(sent('touch-event').length).toBe(1);

    // 노는 중 이어서 보낸 말은 곧바로 전송
    useVisitStore.getState().say('나도 아직');
    expect(sent('chat-message').map(m => m.data.text)).toContain('나도 아직');

    // 다 놀고 나면 돌아온다
    jest.advanceTimersByTime(20_000);
    expect(useVisitStore.getState().phase).toBe('home');
  });

  it('keeps unacked messages and re-sends until jin acks', () => {
    fromJin('presence-ping', { seq: 1, ts: 1, ack: true });
    const id = usePetLink.getState().sendChat('보고 싶어')!;
    expect(sent('chat-message')).toHaveLength(1);
    // 핑이 계속 오는 동안 10초 뒤 재전송
    for (let i = 0; i < 6; i++) {
      jest.advanceTimersByTime(2_000);
      fromJin('presence-ping', { seq: 2 + i, ts: 2, ack: true });
    }
    expect(sent('chat-message').filter(m => m.data.id === id).length).toBeGreaterThanOrEqual(2);
    fromJin('chat-ack', { ids: [id] });
    expect(useOutboxStore.getState().items.some(i => i.id === id)).toBe(false);
  });

  it('does not re-send while jin is offline', () => {
    usePetLink.setState({ partnerBye: { reason: 'quit', at: Date.now() + 1 } });
    usePetLink.getState().sendChat('자?');
    sock.emitted = [];
    jest.advanceTimersByTime(30_000);
    expect(sent('chat-message')).toHaveLength(0);
  });

  it('records chats from the ohs desktop pet as PC messages', () => {
    sock.fire('message', {
      key: 'broadcast',
      who: 'JH',
      eventType: 'chat-message',
      data: { id: 'JH-pc-1', text: 'PC 에서', delayMs: 0 },
    });
    const e = useHistoryStore.getState().entries.find(x => x.id === 'JH-pc-1');
    expect(e?.fromPc).toBe(true);
  });

  it('asks jin for energy/affection on connect (sync-request)', () => {
    usePetLink.getState().stop();
    usePetLink.getState().start();
    sock = sockets[sockets.length - 1];
    sock.connected = true;
    sock.fire('connect');
    expect(sent('sync-request')).toHaveLength(1);
  });

  it('revives jin only when the pet has fainted', () => {
    fromJin('battery-event', { battery: 30 });
    expect(usePetLink.getState().revivePartner()).toBe(false);
    expect(sent('revive-event')).toHaveLength(0);
    fromJin('battery-event', { battery: 0 });
    expect(usePetLink.getState().revivePartner()).toBe(true);
    expect(sent('revive-event')).toHaveLength(1);
    const revived = usePetLink.getState().partnerRevived;
    fromJin('battery-event', { battery: 50 });
    expect(usePetLink.getState().partnerRevived).toBe(revived + 1);
  });

  it('sends touches with the desktop wire names and tracks affection gains', () => {
    usePetLink.getState().sendTouch('pet');
    usePetLink.getState().sendTouch('slap');
    expect(sent('touch-event')[0].data.kind).toBe('pet');
    expect(sent('slap-event')).toHaveLength(1);
    fromJin('love-event', { love: 40 });
    const g = usePetLink.getState().partnerLoveGain;
    fromJin('love-event', { love: 45 });
    expect(usePetLink.getState().partnerLoveGain).toBe(g + 1);
    fromJin('love-event', { love: 120 }); // 동기화 점프는 +5 연출 없음
    expect(usePetLink.getState().partnerLoveGain).toBe(g + 1);
  });

  it('greets with press-event and mirrors jin touches and the PC pet gauges', () => {
    usePetLink.getState().pressSelf();
    expect(sent('press-event')).toHaveLength(1);
    fromJin('touch-event', { kind: 'kiss', ts: 1 });
    expect(usePetLink.getState().touchedMe?.kind).toBe('kiss');
    sock.fire('message', {
      key: 'broadcast',
      who: 'JH',
      eventType: 'battery-event',
      data: { battery: 77 },
    });
    expect(usePetLink.getState().selfBattery).toBe(77);
  });

  it('also sends the chat to jin’s dashboard as ohs (once, not on re-sends)', () => {
    fromJin('presence-ping', { seq: 1, ts: 1, ack: true });
    const id = usePetLink.getState().sendChat('대시보드에도!')!;
    const visits = () =>
      sock.emitted.filter(m => m.who === 'ohs' && m.eventType === 'petChatVisit');
    expect(visits()).toHaveLength(1);
    expect(visits()[0].data).toMatchObject({ id, text: '대시보드에도!' });
    jest.advanceTimersByTime(12_000);
    fromJin('presence-ping', { seq: 2, ts: 2, ack: true });
    jest.advanceTimersByTime(2_000);
    expect(sent('chat-message').filter(m => m.data.id === id).length).toBeGreaterThanOrEqual(2);
    expect(visits()).toHaveLength(1);
  });
});

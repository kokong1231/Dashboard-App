// ohs 폰 채팅 → ohs 후드 캐릭터가 놀러와 읽어 주는 방문 순서
type Listener = (type: string, data: unknown) => void;
jest.mock('../src/store/useLinkStore', () => {
  const listeners: Listener[] = [];
  return {
    listeners,
    onLinkEvent: (fn: Listener) => {
      listeners.push(fn);
      return () => {};
    },
  };
});
jest.mock('../src/store/usePrankStore', () => ({
  usePrankStore: { getState: () => ({ inc: { plan: null } }) },
}));
jest.mock('../src/store/useCrossLinkStore', () => ({
  ARRIVE_MS: 1300,
  LEAVE_MS: 1100,
  LIVE_LINK_SECTION: 4,
}));

import { lineMs, useChatVisitStore } from '../src/store/useChatVisitStore';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { listeners } = require('../src/store/useLinkStore') as { listeners: Listener[] };
const mockListener: Listener = (type, data) => listeners.forEach(fn => fn(type, data));

const send = (id: string, text: string) => mockListener('petChatVisit', { id, text, ts: 1 });

describe('chat visit', () => {
  beforeAll(() => jest.useFakeTimers());
  afterAll(() => jest.useRealTimers());

  it('arrives, reads each line once (in order), lingers, and leaves', () => {
    send('a', '안녕 jin');
    expect(useChatVisitStore.getState().phase).toBe('arrive');
    send('a', '안녕 jin'); // 중복 무시
    send('b', '밥 먹었어?');
    jest.advanceTimersByTime(1300);
    expect(useChatVisitStore.getState().phase).toBe('talk');
    expect(useChatVisitStore.getState().line?.text).toBe('안녕 jin');
    jest.advanceTimersByTime(lineMs('안녕 jin'));
    expect(useChatVisitStore.getState().line?.text).toBe('밥 먹었어?');
    jest.advanceTimersByTime(lineMs('밥 먹었어?'));
    expect(useChatVisitStore.getState().line).toBeNull();
    // 머무는 동안 온 말은 바로 이어서
    send('c', '하나 더');
    expect(useChatVisitStore.getState().line?.text).toBe('하나 더');
    jest.advanceTimersByTime(lineMs('하나 더') + 2600);
    expect(useChatVisitStore.getState().phase).toBe('leave');
    // 떠나는 중에 오면 다 떠난 뒤 다시 온다
    send('d', '잠깐!');
    jest.advanceTimersByTime(1100);
    expect(useChatVisitStore.getState().phase).toBe('arrive');
    jest.advanceTimersByTime(1300);
    expect(useChatVisitStore.getState().line?.text).toBe('잠깐!');
  });

  it('ignores other link events and empty text', () => {
    const before = useChatVisitStore.getState().key;
    mockListener('prank', { id: 'x', text: 'nope' });
    mockListener('petChatVisit', { id: 'y', text: '   ' });
    expect(useChatVisitStore.getState().key).toBe(before);
  });
});

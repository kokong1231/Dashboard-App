// 채팅 방문과 마을 탭에 가려진 섹션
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
import { blockSection, setSectionRect } from '../src/utils/sectionRects';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { listeners } = require('../src/store/useLinkStore') as { listeners: Listener[] };
const mockListener: Listener = (type, data) => listeners.forEach(fn => fn(type, data));

const send = (id: string, text: string) => mockListener('petChatVisit', { id, text, ts: 1 });

describe('chat visit 과 가려진 섹션 (마을 탭)', () => {
  const big = { x: 0, y: 0, w: 300, h: 300 };
  const state = () => useChatVisitStore.getState();
  const finish = () => {
    for (let i = 0; i < 20; i++) jest.advanceTimersByTime(7000);
  };

  beforeEach(() => {
    jest.useFakeTimers();
    finish();
  });
  afterEach(() => {
    blockSection(4, false);
    finish();
    setSectionRect(1, null);
    setSectionRect(4, null);
    jest.useRealTimers();
  });

  it('방문 중인 섹션이 가려지면 다른 섹션으로 옮겨 이어 읽는다', () => {
    setSectionRect(4, big);
    send('v1', '첫 마디');
    jest.advanceTimersByTime(1300);
    expect(state().section).toBe(4);
    setSectionRect(1, big);
    blockSection(4, true);
    expect(state().section).toBe(1);
    expect(state().phase).toBe('talk');
    expect(state().line?.text).toBe('첫 마디');
  });

  it('갈 곳이 없으면 읽기를 멈췄다가, 풀리면 끊긴 말부터 다시 읽는다', () => {
    setSectionRect(4, big);
    send('v2', '가');
    send('v3', '나');
    jest.advanceTimersByTime(1300);
    blockSection(4, true);
    expect(state().phase).toBe('idle');
    finish();
    expect(state().phase).toBe('idle');
    blockSection(4, false);
    expect(state().phase).toBe('arrive');
    jest.advanceTimersByTime(1300);
    expect(state().line?.text).toBe('가');
    jest.advanceTimersByTime(lineMs('가'));
    expect(state().line?.text).toBe('나');
  });

  it('가려진 동안 온 말은 읽지 않고 두었다가 풀리면 온다', () => {
    blockSection(4, true);
    send('v4', '기다려');
    finish();
    expect(state().phase).toBe('idle');
    blockSection(4, false);
    jest.advanceTimersByTime(1300);
    expect(state().section).toBe(4);
    expect(state().line?.text).toBe('기다려');
  });
});

/**
 * @format
 */

// 마을 탭이 보이는 동안 라이브 링크 칸에는 캐릭터·손님·장난이 오지 않는다
import React from 'react';
import { StyleSheet, View } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import ChatVisitor from '../src/components/ChatVisitor';
import PrankVisitor from '../src/components/PrankVisitor';
import RoamingCritter from '../src/components/RoamingCritter';
import { Guest, PacketStream } from '../src/components/CrossLinkGuest';
import { useVillageStore } from '../src/village/useVillageStore';
import { useChatVisitStore } from '../src/store/useChatVisitStore';
import { usePrankStore } from '../src/store/usePrankStore';
import { useCrossLinkStore } from '../src/store/useCrossLinkStore';
import { sectionRects, setSectionRect } from '../src/utils/sectionRects';

/* eslint-disable @typescript-eslint/no-require-imports */
// 애니메이션은 곧바로 목표값이 되게 한다
jest.mock('react-native-reanimated', () => {
  const R = require('react');
  const { View, Text } = require('react-native');
  const chain: object = new Proxy(function () {}, { get: () => () => chain });
  const same = (v: unknown) => v;
  const mutable = (init: unknown) => {
    const sv = {
      value: init,
      get: () => sv.value,
      set: (v: unknown) => {
        sv.value = v;
      },
    };
    return sv;
  };
  return {
    __esModule: true,
    default: { View, Text },
    makeMutable: mutable,
    useSharedValue: (init: unknown) => R.useState(() => mutable(init))[0],
    useAnimatedStyle: (f: () => object) => f(),
    useAnimatedReaction: () => {},
    cancelAnimation: () => {},
    withTiming: same,
    withSpring: same,
    withRepeat: same,
    withSequence: (...v: unknown[]) => v[v.length - 1],
    withDelay: (_: number, v: unknown) => v,
    Easing: new Proxy({}, { get: () => () => (t: number) => t }),
    FadeIn: chain,
    FadeOut: chain,
    ZoomIn: chain,
  };
});
jest.mock('../src/components/CrossLinkGuest', () => ({
  SPRITE_W: 48,
  SPRITE_H: 48,
  Guest: () => null,
  PacketStream: () => null,
}));
jest.mock('../src/store/useChatVisitStore', () => ({
  useChatVisitStore: require('zustand').create(() => ({
    phase: 'idle',
    key: 1,
    section: 4,
    line: null,
  })),
}));
jest.mock('../src/store/usePrankStore', () => ({
  usePrankStore: require('zustand').create(() => ({
    inc: { phase: 'idle', key: 0, plan: null, line: null },
    out: { phase: 'idle', plan: null },
    startFix: jest.fn(() => 1000),
    fixDone: jest.fn(),
  })),
}));
jest.mock('../src/hooks/useFallKind', () => ({
  useFallKind: () => 'petal',
  getFallKind: () => 'petal',
}));

/** 라이브 링크(4)는 오른쪽 위, 5 는 그 아래 */
const LIVE = { x: 700, y: 0, w: 300, h: 300 };
const BELOW = { x: 700, y: 308, w: 300, h: 300 };
const inLive = { x: 700 - 48, y: 0 };

type Measurable = { measureInWindow: (cb: (...a: number[]) => void) => void };

let r: ReactTestRenderer.ReactTestRenderer | undefined;
const render = (el: React.ReactElement) =>
  act(() => {
    r = ReactTestRenderer.create(el);
  });
const overlayLayout = () =>
  act(() => {
    r!.root
      .findAll(n => typeof n.type === 'string' && !!n.props.onLayout)[0]
      .props.onLayout({ nativeEvent: { layout: { width: 1000, height: 700 } } });
  });
const show = (on: boolean) => act(() => useVillageStore.getState().setVisible(on));
const tick = (ms: number) => act(() => void jest.advanceTimersByTime(ms));

beforeEach(() => {
  jest.useFakeTimers();
  // RN 의 View 대역은 measureInWindow 가 아무것도 하지 않는다
  const view = (View as unknown as { prototype: Measurable }).prototype;
  view.measureInWindow = cb => cb(0, 0, 1000, 700);
  setSectionRect(4, LIVE);
  setSectionRect(5, BELOW);
});

afterEach(() => {
  act(() => r?.unmount());
  r = undefined;
  act(() => useVillageStore.getState().setVisible(false));
  act(() => useCrossLinkStore.getState().abort());
  setSectionRect(4, null);
  setSectionRect(5, null);
  jest.clearAllMocks();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('마을 탭이 보이면 4번 칸은 후보에서 빠지고, 벗어나면 최신 위치로 돌아온다', () => {
  show(true);
  expect([...sectionRects.keys()]).toEqual([5]);
  setSectionRect(4, BELOW); // 가려진 동안 다시 잰 값
  expect(sectionRects.has(4)).toBe(false);
  show(false);
  expect(sectionRects.get(4)).toEqual(BELOW);
});

test('채팅 손님은 마을 위에 나타나지 않고, 다른 칸으로 올 때도 패킷이 지나가지 않는다', () => {
  render(<ChatVisitor />);
  overlayLayout();
  act(() => useChatVisitStore.setState({ phase: 'arrive', section: 4 }));
  expect(r!.root.findAllByType(Guest)).toHaveLength(1);
  show(true);
  expect(r!.root.findAllByType(Guest)).toHaveLength(0);
  act(() => useChatVisitStore.setState({ section: 5 }));
  expect(r!.root.findAllByType(Guest)).toHaveLength(1);
  expect(r!.root.findAllByType(PacketStream)).toHaveLength(0);
  show(false);
  expect(r!.root.findAllByType(PacketStream)).toHaveLength(1);
});

test('4번 칸 장난 손님은 마을 탭이 보이는 동안 나타나지 않는다', () => {
  render(<PrankVisitor />);
  overlayLayout();
  act(() =>
    usePrankStore.setState({
      inc: { phase: 'arrive', key: 1, plan: { section: 4 }, line: null } as never,
    }),
  );
  expect(r!.root.findAllByType(Guest)).toHaveLength(1);
  show(true);
  expect(r!.root.findAllByType(Guest)).toHaveLength(0);
  show(false);
  expect(r!.root.findAllByType(Guest)).toHaveLength(1);
  act(() => usePrankStore.setState({ inc: { phase: 'idle', plan: null } as never }));
});

/** 몽글이의 화면 위치 */
const critter = () => {
  const mover = r!.root.findAll(
    n => typeof n.type === 'string' && StyleSheet.flatten(n.props.style)?.width === 48,
  )[0];
  const t: Record<string, number> = Object.assign(
    {},
    ...(StyleSheet.flatten(mover.props.style).transform as object[]),
  );
  return { x: t.translateX, y: t.translateY };
};
const overLive = (p: { x: number; y: number }) =>
  p.x > inLive.x && p.x < LIVE.x + LIVE.w && p.y > -48 && p.y < LIVE.h;

/** 화면 안, 아래 칸에 있음 */
const onBelow = (p: { x: number; y: number }) =>
  p.x >= BELOW.x && p.x < BELOW.x + BELOW.w && p.y > BELOW.y && p.y < BELOW.y + BELOW.h;

function startCritter() {
  // 첫 후보(4번 칸)에서 시작해, 다른 칸으로 날아가지 않고 그 안에서 걷게
  jest.spyOn(Math, 'random').mockReturnValue(0.3);
  render(<RoamingCritter />);
  overlayLayout();
}

test('4번 칸에 있던 몽글이는 마을 탭이 보이면 바로 나가고, 그 칸으로 돌아오지 않는다', () => {
  startCritter();
  tick(2300);
  expect(overLive(critter())).toBe(true);
  show(true);
  expect(onBelow(critter())).toBe(true);
  for (let i = 0; i < 40; i++) {
    tick(1500);
    expect(onBelow(critter())).toBe(true);
  }
});

test('4번 칸 장난은 마을 탭이 보이면 연출 없이 끝낸다', () => {
  startCritter();
  show(true);
  act(() =>
    usePrankStore.setState({
      inc: { phase: 'pranked', key: 2, plan: { section: 4, victimLines: ['!'] } } as never,
    }),
  );
  // 수습 연출(빗자루·시간) 없이 그 자리에서
  expect(usePrankStore.getState().startFix).toHaveBeenCalledTimes(1);
  expect(usePrankStore.getState().fixDone).toHaveBeenCalledTimes(1);
  expect(overLive(critter())).toBe(false);
  act(() => usePrankStore.setState({ inc: { phase: 'idle', plan: null } as never }));
});

test('마을 탭에서 교차 매칭이 시작되면 탭이 돌아온 뒤 4번 칸에 도착한다', () => {
  startCritter();
  show(true);
  // 탭 전환보다 몽글이가 먼저 소식을 들어도 접지 않는다
  act(() => useCrossLinkStore.getState().start('둘은 잘 맞아요'));
  expect(useCrossLinkStore.getState().phase).toBe('summon');
  show(false);
  tick(5000);
  expect(['arrive', 'talk']).toContain(useCrossLinkStore.getState().phase);
});

test('4번 칸으로 가던 길에 마을을 열어도 장난은 수습된 것으로 끝난다', () => {
  // 실제 스토어처럼 단계를 따른다: 수습 시작 전의 fixDone 은 무시
  const phaseIs = (phase: string) => {
    const { inc } = usePrankStore.getState();
    usePrankStore.setState({ inc: { ...inc, phase } as never });
  };
  usePrankStore.setState({
    startFix: jest.fn(() => {
      if (usePrankStore.getState().inc.phase !== 'pranked') return 0;
      phaseIs('fixing');
      return 1000;
    }),
    fixDone: jest.fn(() => {
      if (usePrankStore.getState().inc.phase === 'fixing') phaseIs('idle');
    }),
  });
  startCritter();
  tick(2300);
  act(() =>
    usePrankStore.setState({
      inc: { phase: 'pranked', key: 3, plan: { section: 4, victimLines: ['!'] } } as never,
    }),
  );
  // 아직 날아가는 중 — 수습 전
  expect(usePrankStore.getState().inc.phase).toBe('pranked');
  show(true);
  expect(usePrankStore.getState().inc.phase).toBe('idle');
  act(() => usePrankStore.setState({ inc: { phase: 'idle', plan: null } as never }));
});

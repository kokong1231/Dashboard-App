/**
 * @format
 */

// 마을 탭이 보이는 동안 라이브 링크 칸에는 캐릭터·장난·글리치가 오지 않는다
import React from 'react';
import { StyleSheet, View } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import PrankVisitor from '../src/components/PrankVisitor';
import GlitchView from '../src/components/GlitchView';
import HoloCritter from '../src/components/HoloCritter';
import PrankSection from '../src/components/PrankFx';
import { Guest, PacketStream } from '../src/components/CrossLinkGuest';
import { useVillageStore } from '../src/village/useVillageStore';
import { usePrankStore } from '../src/store/usePrankStore';
import { useCrossLinkStore } from '../src/store/useCrossLinkStore';
import {
  corruptionLevel,
  isSectionBlocked,
  sectionRects,
  setSectionRect,
} from '../src/utils/sectionRects';

/* eslint-disable @typescript-eslint/no-require-imports */
// 애니메이션은 곧바로 목표값이 되게 한다
jest.mock('react-native-reanimated', () => {
  const R = require('react');
  const { View, Text, Image } = require('react-native');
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
    default: { View, Text, Image },
    makeMutable: mutable,
    useSharedValue: (init: unknown) => R.useState(() => mutable(init))[0],
    useAnimatedStyle: (f: () => object) => f(),
    useDerivedValue: (f: () => unknown) => ({ value: f() }),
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
jest.mock('../src/store/usePrankStore', () => ({
  usePrankStore: require('zustand').create(() => ({
    inc: { phase: 'idle', key: 0, plan: null, line: null },
    out: { phase: 'idle', plan: null },
    startFix: jest.fn(() => 1000),
    fixDone: jest.fn(),
  })),
}));
jest.mock('../src/components/PrankFx', () => ({ __esModule: true, default: () => null }));
// @2x 파일만 있어 jest 가 찾지 못한다
jest.mock('../src/assets/noise.png', () => 1, { virtual: true });
jest.mock('../src/utils/ambient', () => ({
  startAmbient: (sv: { value: unknown }, v: unknown) => {
    sv.value = v;
  },
}));
jest.mock('../src/utils/diagnostics', () => ({
  runDiagnostics: () => [{ label: 'net', value: 'ok', level: 'ok' }],
  summarize: () => ({ level: 'ok', text: 'ALL OK' }),
}));
jest.mock('../src/store/useMediaStore', () => ({
  useMediaStore: { getState: () => ({ expanded: false }) },
}));

/** 라이브 링크(5)는 오른쪽 위, 6 은 그 아래 */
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
  setSectionRect(5, LIVE);
  setSectionRect(6, BELOW);
});

afterEach(() => {
  act(() => r?.unmount());
  r = undefined;
  act(() => useVillageStore.getState().setVisible(false));
  act(() => useCrossLinkStore.getState().abort());
  setSectionRect(5, null);
  setSectionRect(6, null);
  jest.clearAllMocks();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('마을 탭이 보이면 5번 칸은 후보에서 빠지고, 벗어나면 최신 위치로 돌아온다', () => {
  show(true);
  expect([...sectionRects.keys()]).toEqual([6]);
  setSectionRect(5, BELOW); // 가려진 동안 다시 잰 값
  expect(sectionRects.has(5)).toBe(false);
  show(false);
  expect(sectionRects.get(5)).toEqual(BELOW);
});

test('5번 칸 장난 손님은 마을 탭이 보이는 동안 나타나지 않는다', () => {
  render(<PrankVisitor />);
  overlayLayout();
  act(() =>
    usePrankStore.setState({
      inc: { phase: 'arrive', key: 1, plan: { section: 5 }, line: null } as never,
    }),
  );
  expect(r!.root.findAllByType(Guest)).toHaveLength(1);
  show(true);
  expect(r!.root.findAllByType(Guest)).toHaveLength(0);
  // 다른 칸으로 올 때도 패킷이 지도를 가로지르지 않는다
  act(() =>
    usePrankStore.setState({
      inc: { phase: 'arrive', key: 1, plan: { section: 6 }, line: null } as never,
    }),
  );
  expect(r!.root.findAllByType(Guest)).toHaveLength(1);
  expect(r!.root.findAllByType(PacketStream)).toHaveLength(0);
  show(false);
  expect(r!.root.findAllByType(PacketStream)).toHaveLength(1);
  act(() => usePrankStore.setState({ inc: { phase: 'idle', plan: null } as never }));
});

/** 펫의 화면 위치 */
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
  // 첫 후보(5번 칸)에서 시작해, 다른 칸으로 날아가지 않고 그 안에서 걷게
  jest.spyOn(Math, 'random').mockReturnValue(0.3);
  render(<HoloCritter />);
  overlayLayout();
}

test('5번 칸에 있던 펫은 마을 탭이 보이면 바로 나가고, 그 칸으로 돌아오지 않는다', () => {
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

test('5번 칸 장난은 마을 탭이 보이면 연출 없이 끝낸다', () => {
  startCritter();
  show(true);
  act(() =>
    usePrankStore.setState({
      inc: { phase: 'pranked', key: 2, plan: { section: 5, victimLines: ['!'] } } as never,
    }),
  );
  // 수습 연출 없이 그 자리에서
  expect(usePrankStore.getState().startFix).toHaveBeenCalledTimes(1);
  expect(usePrankStore.getState().fixDone).toHaveBeenCalledTimes(1);
  expect(overLive(critter())).toBe(false);
  act(() => usePrankStore.setState({ inc: { phase: 'idle', plan: null } as never }));
});

test('마을 탭에서 교차 매칭이 시작되면 탭이 돌아온 뒤 5번 칸에 도착한다', () => {
  startCritter();
  show(true);
  // 탭 전환보다 펫이 먼저 소식을 들어도 접지 않는다
  act(() => useCrossLinkStore.getState().start('둘은 잘 맞아요'));
  expect(useCrossLinkStore.getState().phase).toBe('summon');
  show(false);
  tick(5000);
  expect(['arrive', 'talk']).toContain(useCrossLinkStore.getState().phase);
});

test('5번 칸으로 가던 길에 마을을 열어도 장난은 수습된 것으로 끝난다', () => {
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
      inc: { phase: 'pranked', key: 3, plan: { section: 5, victimLines: ['!'] } } as never,
    }),
  );
  // 아직 날아가는 중 — 수습 전
  expect(usePrankStore.getState().inc.phase).toBe('pranked');
  show(true);
  expect(usePrankStore.getState().inc.phase).toBe('idle');
  act(() => usePrankStore.setState({ inc: { phase: 'idle', plan: null } as never }));
});

/** 스프라이트의 터치 처리기 */
const sprite = () =>
  r!.root.findAll(n => !!n.props.onResponderRelease && !!n.props.hitSlop)[0].props;
const diagOpen = () => r!.root.findAll(n => n.props.children === '> diag --quick').length > 0;
const tapSprite = () => {
  act(() => {
    const e = { nativeEvent: { touches: [] }, touchHistory: TOUCH } as never;
    sprite().onResponderGrant(e);
    sprite().onResponderRelease(e);
  });
  tick(300);
};
const TOUCH = {
  touchBank: [],
  numberActiveTouches: 0,
  indexOfSingleActiveTouch: -1,
  mostRecentTimeStamp: 0,
};

test('5번 칸에서 열어 둔 점검 로그는 마을 탭이 보이면 닫힌다', () => {
  startCritter();
  tick(2300);
  tapSprite();
  expect(diagOpen()).toBe(true);
  show(true);
  expect(diagOpen()).toBe(false);
});

test('아래 칸에서 연 점검 로그는 마을 지도를 덮지 않고 옆으로 비켜선다', () => {
  const W = 232;
  const H = 260;
  const panel = () =>
    r!.root.findAll(
      n => typeof n.type === 'string' && !!n.props.onLayout && styleOf(n).width === W,
    )[0];
  const at = () => {
    const [{ translateX: x }, { translateY: y }] = styleOf(panel()).transform as never as [
      { translateX: number },
      { translateY: number },
    ];
    return { x, y };
  };
  show(true);
  startCritter();
  tick(2300);
  expect(onBelow(critter())).toBe(true);
  tapSprite();
  act(() => panel().props.onLayout({ nativeEvent: { layout: { width: W, height: H } } }));
  tick(200);
  // 높이로는 지도에 걸치지만 옆으로 나가 있다
  expect(at().y).toBeLessThan(LIVE.h);
  expect(at().x + W).toBeLessThanOrEqual(LIVE.x);
  // 마을을 닫으면 평소처럼 펫 머리 위
  show(false);
  tick(200);
  expect(at().x + W).toBeGreaterThan(LIVE.x);
});

const styleOf = (n: ReactTestRenderer.ReactTestInstance) => StyleSheet.flatten(n.props.style) ?? {};
/** 전송 링크(높이 1)·패킷·접속 링(60) */
const transferParts = () =>
  r!.root.findAll(n => {
    if (typeof n.type !== 'string') return false;
    const st = styleOf(n);
    return (
      st.position === 'absolute' &&
      typeof st.left === 'number' &&
      typeof st.top === 'number' &&
      ((st.width === 60 && st.height === 60) ||
        ((st.width === 4 || st.width === 6) && st.width === st.height) ||
        (st.height === 1 && Array.isArray(st.transform)))
    );
  });
const goPrank = () =>
  act(() =>
    usePrankStore.setState({
      out: { phase: 'plotting', plan: null } as never,
    }),
  );
const leave = () =>
  act(() =>
    usePrankStore.setState({
      out: { phase: 'leaving', plan: { prankLines: ['hehe'], section: 1 } } as never,
    }),
  );

test('순간이동 연출은 마을 위를 지나가면 그리지 않는다', () => {
  // 왼쪽 가운데 칸에서 화면 오른쪽 밖으로 — 5번 칸을 가로지른다
  const LEFT = { x: 300, y: 0, w: 390, h: 250 };
  setSectionRect(3, LEFT);
  setSectionRect(6, null);
  usePrankStore.setState({ departed: jest.fn() });
  for (const on of [false, true]) {
    show(true); // 3번 칸에서 시작하게
    startCritter();
    tick(2300);
    show(on);
    goPrank();
    leave();
    tick(900 + 450);
    if (on) {
      // 출발지의 접속 링만 남는다
      expect(transferParts()).toHaveLength(1);
      expect(styleOf(transferParts()[0]).left as number).toBeLessThan(LIVE.x - 60);
    } else expect(transferParts().length).toBeGreaterThan(3);
    act(() => r!.unmount());
    r = undefined;
    act(() => usePrankStore.setState({ out: { phase: 'idle', plan: null } as never }));
  }
  setSectionRect(3, null);
});

const glitch = (hidden: boolean) => (
  <GlitchView seed={5} hidden={hidden}>
    <View />
  </GlitchView>
);
const badge = (text: string) =>
  r!.root.findAll(n => typeof n.type === 'string' && n.props.children === text).length > 0;

test('GlitchView 는 가려진 동안 잰 위치를 목록에 올리지 않고, 내려가면 등록을 지운다', () => {
  show(true);
  render(glitch(true));
  overlayLayout();
  expect(sectionRects.has(5)).toBe(false);
  expect(r!.root.findByType(PrankSection).props.seed).toBe(-1);
  show(false);
  expect(sectionRects.get(5)).toEqual({ x: 0, y: 0, w: 1000, h: 700 });
  show(true);
  act(() => r!.unmount());
  show(false);
  expect(sectionRects.has(5)).toBe(false);
});

test('마을 탭을 오래 보다 닫아도 라이브 링크는 정상 신호로 돌아온다', () => {
  render(glitch(false));
  tick(20 * 60_000);
  expect(badge('▲▲▲ DANGER')).toBe(true);
  show(true);
  act(() => r!.update(glitch(true)));
  expect(badge('▲▲▲ DANGER')).toBe(false);
  tick(20 * 60_000);
  expect(corruptionLevel(5)).toBeGreaterThan(0);
  show(false);
  expect(corruptionLevel(5)).toBe(0);
  act(() => r!.update(glitch(false)));
  expect(badge('▲▲▲ DANGER')).toBe(false);
});

test('보이지 않던 마을 탭을 다시 닫아도 오염 시계는 그대로다', () => {
  show(true);
  show(false);
  tick(20 * 60_000);
  show(false);
  expect(corruptionLevel(5)).toBe(1);
  expect(isSectionBlocked(5)).toBe(false);
});

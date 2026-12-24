/**
 * @format
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import LiveVillageSection from '../src/components/LiveVillageSection';
import SwipeTabs from '../src/components/SwipeTabs';
import { useVillageStore } from '../src/village/useVillageStore';
import { useCrossLinkStore } from '../src/store/useCrossLinkStore';

jest.mock('../src/components/LiveLinkWidget', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/village/VillageTab', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/SwipeTabs', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/SeasonPile', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/SeasonFall', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/PrankFx', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../src/hooks/useFallKind', () => ({ useFallKind: () => 'snow' }));

let r: ReactTestRenderer.ReactTestRenderer;

beforeEach(() => {
  useVillageStore.setState({ full: false, visible: false });
  useCrossLinkStore.setState({ phase: 'idle' });
  act(() => {
    r = ReactTestRenderer.create(<LiveVillageSection />);
  });
});

afterEach(() => act(() => r.unmount()));

const tabs = () => r.root.findByType(SwipeTabs).props;
/** 쌓임·내림 효과를 감싼 층이 화면에 보이는지 */
const effectsShown = () => {
  const layer = r.root.findAll(
    n => typeof n.type === 'string' && n.props.testID === 'section-fx-effects',
  )[0];
  return StyleSheet.flatten(layer.props.style).display !== 'none';
};
const prankOff = () =>
  r.root.findAll(n => typeof n.type !== 'string' && n.props.seed === 4 && 'off' in n.props)[0].props
    .off;

test('탭 구성, 보이는 탭 알림, 전체 화면, 교차 매칭 시 첫 탭 복귀', () => {
  expect(tabs().tabs.map((t: { label: string }) => t.label)).toEqual(['라이브 링크', '마을']);
  expect(tabs().tabs[1]).toMatchObject({ lazy: true, capturesHorizontalGestures: true });

  act(() => tabs().onIndexChange(1));
  expect(tabs().index).toBe(1);
  expect(useVillageStore.getState().visible).toBe(true);

  act(() => useVillageStore.getState().setFull(true));
  expect(tabs().hideTabBar).toBe(true);

  act(() => useCrossLinkStore.setState({ phase: 'summon' }));
  expect(tabs().index).toBe(0);
  expect(useVillageStore.getState().full).toBe(false);
  act(() => tabs().onIndexChange(0));
  expect(useVillageStore.getState().visible).toBe(false);

  // 연출이 끝나도 마을로 끌고 가지 않는다
  act(() => useCrossLinkStore.setState({ phase: 'idle' }));
  expect(tabs().index).toBe(0);
});

test('마을 탭이 보이는 동안만 그 칸의 쌓임 효과를 끈다', () => {
  expect(effectsShown()).toBe(true);
  act(() => tabs().onIndexChange(1));
  expect(effectsShown()).toBe(false);
  act(() => tabs().onIndexChange(0));
  expect(effectsShown()).toBe(true);
});

test('마을 탭이 보이는 동안 그 칸의 장난 연출을 끈다', () => {
  expect(prankOff()).toBe(false);
  act(() => tabs().onIndexChange(1));
  expect(prankOff()).toBe(true);
  act(() => tabs().onIndexChange(0));
  expect(prankOff()).toBe(false);
});

test('교차 매칭 중에 마을 탭을 열면 연출을 접는다', () => {
  act(() => useCrossLinkStore.setState({ phase: 'talk', text: '궁합' }));
  act(() => tabs().onIndexChange(1));
  expect(useCrossLinkStore.getState().phase).toBe('idle');
});

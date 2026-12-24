/**
 * @format
 */

import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import NewsWidget from '../src/components/NewsWidget';
import SwipeTabsPanel from '../src/components/SwipeTabsPanel';
import { useVillageStore } from '../src/village/useVillageStore';
import { useCrossLinkStore } from '../src/store/useCrossLinkStore';

jest.mock('../src/components/LiveLinkWidget', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/village/VillageTab', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/SwipeTabsPanel', () => ({ __esModule: true, default: () => null }));

const props = (r: ReactTestRenderer.ReactTestRenderer) => r.root.findByType(SwipeTabsPanel).props;

test('탭 구성, 보이는 탭 알림, 전체 화면, 교차 매칭 시 첫 탭 복귀', () => {
  let r!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    r = ReactTestRenderer.create(<NewsWidget />);
  });
  expect(props(r).tabs.map((t: { label: string }) => t.label)).toEqual(['LIVE::LINK', 'VILLAGE']);
  expect(props(r).tabs[1]).toMatchObject({ lazy: true, capturesHorizontalGestures: true });

  act(() => props(r).onIndexChange(1));
  expect(props(r).index).toBe(1);
  expect(useVillageStore.getState().visible).toBe(true);

  act(() => useVillageStore.getState().setFull(true));
  expect(props(r).hideTabBar).toBe(true);

  act(() => useCrossLinkStore.setState({ phase: 'summon' }));
  expect(props(r).index).toBe(0);
  expect(useVillageStore.getState().full).toBe(false);
  // 탭이 넘어가기를 기다리지 않고 칸을 바로 푼다 — 펫이 그 칸으로 와야 한다
  expect(useVillageStore.getState().visible).toBe(false);
  act(() => props(r).onIndexChange(0));

  // 연출이 끝나도 마을로 끌고 가지 않는다
  act(() => useCrossLinkStore.setState({ phase: 'idle' }));
  expect(props(r).index).toBe(0);
});

test('대시보드가 내려가면 마을 표시도 풀린다', () => {
  let r!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    r = ReactTestRenderer.create(<NewsWidget />);
  });
  act(() => props(r).onIndexChange(1));
  act(() => r.unmount());
  expect(useVillageStore.getState().visible).toBe(false);
});

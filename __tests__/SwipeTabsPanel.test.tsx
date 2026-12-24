/**
 * @format
 */

import React from 'react';
import { ScrollView, Text, TouchableOpacity } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import SwipeTabsPanel, { SwipeTab } from '../src/components/SwipeTabsPanel';

// 글자 해독 연출(타이머 애니메이션)만 일반 Text 로 바꾼다
/* eslint-disable @typescript-eslint/no-require-imports */
jest.mock('../src/components/DecodeText', () => {
  const { Text: T } = require('react-native');
  return { __esModule: true, default: (props: object) => <T {...props} /> };
});

const WIDTH = 300;
const tabs: SwipeTab[] = ['A', 'B', 'C'].map(k => ({
  key: k,
  label: k,
  lazy: k !== 'A',
  render: () => <Text>{`page-${k}`}</Text>,
}));

type Renderer = ReactTestRenderer.ReactTestRenderer;

function render(el: React.ReactElement): Renderer {
  let r!: Renderer;
  act(() => {
    r = ReactTestRenderer.create(el);
  });
  return r;
}

const texts = (r: Renderer) => r.root.findAllByType(Text).map(t => t.props.children);
const buttons = (r: Renderer) => r.root.findAllByType(TouchableOpacity);
const press = (r: Renderer, i: number) => act(() => buttons(r)[i].props.onPress());

function layout(r: Renderer) {
  const pager = r.root.findAll(n => typeof n.props.onLayout === 'function')[0];
  act(() => pager.props.onLayout({ nativeEvent: { layout: { width: WIDTH, height: 200 } } }));
}

function swipeTo(r: Renderer, x: number) {
  act(() => {
    const pager = r.root.findByType(ScrollView);
    pager.props.onScrollBeginDrag();
    pager.props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { x, y: 0 } } });
  });
}

test('기존 형태: 첫 탭이 활성이고 탭 줄이 보임', () => {
  const r = render(<SwipeTabsPanel tabs={tabs} />);
  layout(r);
  expect(texts(r)).toEqual(['▸ A', 'B', 'C', 'page-A']);
});

test('탭 줄에서 두 번째 탭을 누르면 onIndexChange(1) 한 번', () => {
  const onIndexChange = jest.fn();
  const r = render(<SwipeTabsPanel tabs={tabs} onIndexChange={onIndexChange} />);
  layout(r);
  expect(onIndexChange).not.toHaveBeenCalled();
  press(r, 1);
  press(r, 1);
  swipeTo(r, WIDTH);
  expect(onIndexChange.mock.calls).toEqual([[1]]);
  expect(texts(r)).toContain('▸ B');
});

test('스와이프가 끝나면 onIndexChange', () => {
  const onIndexChange = jest.fn();
  const r = render(<SwipeTabsPanel tabs={tabs} onIndexChange={onIndexChange} />);
  layout(r);
  swipeTo(r, WIDTH * 2);
  expect(onIndexChange.mock.calls).toEqual([[2]]);
});

test('index prop 이 바뀌면 그 탭으로 이동하고, 잠그지는 않음', () => {
  const onIndexChange = jest.fn();
  const panel = (index: number) => (
    <SwipeTabsPanel tabs={tabs} index={index} onIndexChange={onIndexChange} />
  );
  const r = render(panel(1));
  layout(r);
  expect(texts(r)).toContain('▸ B');
  expect(texts(r)).toContain('page-B');
  expect(onIndexChange).not.toHaveBeenCalled();

  const scrollTo = jest.spyOn(r.root.findByType(ScrollView).instance, 'scrollTo');
  act(() => r.update(panel(0)));
  expect(texts(r)).toContain('▸ A');
  expect(scrollTo).toHaveBeenCalledWith({ x: 0, animated: true });
  expect(onIndexChange.mock.calls).toEqual([[0]]);

  // 스와이프로 벗어난 뒤 같은 index 로 다시 그려도 끌려가지 않는다
  swipeTo(r, WIDTH * 2);
  act(() => r.update(panel(0)));
  expect(texts(r)).toContain('▸ C');

  // 범위를 벗어나면 양 끝으로
  act(() => r.update(panel(-3)));
  expect(texts(r)).toContain('▸ A');
  act(() => r.update(panel(99)));
  expect(texts(r)).toContain('▸ C');
  expect(onIndexChange.mock.calls).toEqual([[0], [2], [0], [2]]);
});

test('hideTabBar 는 탭 줄만 숨김', () => {
  const r = render(<SwipeTabsPanel tabs={tabs} hideTabBar />);
  layout(r);
  expect(buttons(r)).toHaveLength(0);
  expect(texts(r)).toEqual(['page-A']);
  expect(r.root.findByType(ScrollView).props.scrollEnabled).toBe(true);
});

test('숨겨져 크기가 0 이 돼도 페이지를 내리지 않고 같은 탭에 머묾', () => {
  const r = render(<SwipeTabsPanel tabs={tabs} index={1} />);
  layout(r);
  const page = r.root.findAllByType(Text).find(t => t.props.children === 'page-B');
  const pager = r.root.findAll(n => typeof n.props.onLayout === 'function')[0];
  act(() => pager.props.onLayout({ nativeEvent: { layout: { width: 0, height: 0 } } }));
  expect(r.root.findAllByType(Text)).toContain(page);
  expect(texts(r)).toContain('▸ B');
});

test('가로 제스처를 쓰는 탭에는 옆 탭으로 가는 손잡이가 생기고, 탭 줄을 숨기면 없어짐', () => {
  const capture: SwipeTab[] = tabs.map((t, i) => ({ ...t, capturesHorizontalGestures: i > 0 }));
  const edges = (r: Renderer) =>
    r.root
      .findAll(n => typeof n.props.testID === 'string' && typeof n.type === 'string')
      .map(n => n.props.testID);
  const r = render(<SwipeTabsPanel tabs={capture} index={0} />);
  layout(r);
  expect(edges(r)).toEqual([]);
  act(() => r.update(<SwipeTabsPanel tabs={capture} index={1} />));
  expect(edges(r)).toEqual(['swipe-edge-prev', 'swipe-edge-next']);
  act(() => r.update(<SwipeTabsPanel tabs={capture} index={2} />));
  expect(edges(r)).toEqual(['swipe-edge-prev']);
  act(() => r.update(<SwipeTabsPanel tabs={capture} index={2} hideTabBar />));
  expect(edges(r)).toEqual([]);
});

test('끌지 않았는데 온 스크롤 끝 알림은 방금 고른 탭을 되돌리지 않음', () => {
  const r = render(<SwipeTabsPanel tabs={tabs} index={1} />);
  layout(r);
  press(r, 0);
  act(() =>
    r.root
      .findByType(ScrollView)
      .props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { x: WIDTH, y: 0 } } }),
  );
  expect(texts(r)).toContain('▸ A');
});

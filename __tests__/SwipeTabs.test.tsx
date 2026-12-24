/**
 * @format
 */

import React from 'react';
import { ScrollView, Text, TouchableOpacity } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import SwipeTabs, { SwipeTab } from '../src/components/SwipeTabs';

// 알약 애니메이션만 쓰므로 reanimated 만 최소한으로 대체한다
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: jest.requireActual('react-native').View },
  useSharedValue: (v: number) => jest.requireActual('react').useRef({ value: v }).current,
  useAnimatedStyle: (f: () => object) => f(),
  withSpring: (v: number) => v,
}));

const TABS: SwipeTab[] = [
  { key: 'a', label: 'A', render: () => <Text>첫 화면</Text> },
  { key: 'b', label: 'B', render: () => <Text>둘째 화면</Text>, lazy: true },
];

type Tree = ReactTestRenderer.ReactTestRenderer;

async function render(el: React.ReactElement): Promise<Tree> {
  let tree: Tree | undefined;
  await ReactTestRenderer.act(() => {
    tree = ReactTestRenderer.create(el);
  });
  return tree!;
}

async function update(tree: Tree, el: React.ReactElement) {
  await ReactTestRenderer.act(() => tree.update(el));
}

/** 페이저는 크기를 잰 뒤에야 그려진다 */
async function layout(tree: Tree) {
  const pager = tree.root.findAll(
    n => typeof n.type === 'string' && !!n.props.onLayout && !n.props.onMoveShouldSetResponder,
  )[0];
  await ReactTestRenderer.act(() => {
    pager.props.onLayout({ nativeEvent: { layout: { width: 300, height: 200 } } });
  });
}

async function press(tree: Tree, i: number) {
  await ReactTestRenderer.act(() => {
    tree.root.findAllByType(TouchableOpacity)[i].props.onPress();
  });
}

async function swipeTo(tree: Tree, x: number) {
  await ReactTestRenderer.act(() => {
    tree.root
      .findByType(ScrollView)
      .props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { x, y: 0 } } });
  });
}

const offsetX = (tree: Tree) => tree.root.findByType(ScrollView).props.contentOffset.x;

test('새 props 없이 쓰면 탭 줄과 첫 탭이 그대로 보이고 lazy 탭은 아직 안 그린다', async () => {
  const tree = await render(<SwipeTabs tabs={TABS} />);
  await layout(tree);

  expect(tree.root.findAllByType(TouchableOpacity)).toHaveLength(2);
  expect(offsetX(tree)).toBe(0);
  const json = JSON.stringify(tree.toJSON());
  expect(json).toContain('첫 화면');
  expect(json).not.toContain('둘째 화면');
});

test('두 번째 탭을 누르면 onIndexChange(1) 을 한 번만 부른다', async () => {
  const onIndexChange = jest.fn();
  const tree = await render(<SwipeTabs tabs={TABS} onIndexChange={onIndexChange} />);
  await layout(tree);
  expect(onIndexChange).not.toHaveBeenCalled();

  await press(tree, 1);
  await press(tree, 1);
  await swipeTo(tree, 300);

  expect(onIndexChange.mock.calls).toEqual([[1]]);
});

test('스와이프를 끝내면 onIndexChange 로 알린다', async () => {
  const onIndexChange = jest.fn();
  const tree = await render(<SwipeTabs tabs={TABS} onIndexChange={onIndexChange} />);
  await layout(tree);

  await swipeTo(tree, 300);

  expect(onIndexChange.mock.calls).toEqual([[1]]);
});

test('index prop 이 0 으로 바뀌면 첫 탭으로 간다', async () => {
  const onIndexChange = jest.fn();
  const el = (i: number) => <SwipeTabs tabs={TABS} index={i} onIndexChange={onIndexChange} />;
  const tree = await render(el(1));
  await layout(tree);
  expect(offsetX(tree)).toBe(300);
  expect(JSON.stringify(tree.toJSON())).toContain('둘째 화면');
  expect(onIndexChange).not.toHaveBeenCalled();

  await update(tree, el(0));

  expect(offsetX(tree)).toBe(0);
  expect(onIndexChange.mock.calls).toEqual([[0]]);
});

test('index 는 범위 안으로 맞추고, 값이 그대로면 사용자가 옮긴 탭을 되돌리지 않는다', async () => {
  const onIndexChange = jest.fn();
  const el = (i: number) => <SwipeTabs tabs={TABS} index={i} onIndexChange={onIndexChange} />;
  const tree = await render(el(0));
  await layout(tree);

  await update(tree, el(9));
  expect(offsetX(tree)).toBe(300);

  await press(tree, 0);
  await update(tree, el(9));
  expect(offsetX(tree)).toBe(0);
  expect(onIndexChange.mock.calls).toEqual([[1], [0]]);
});

test('hideTabBar 는 탭 줄만 숨긴다', async () => {
  const tree = await render(<SwipeTabs tabs={TABS} hideTabBar />);
  await layout(tree);

  expect(tree.root.findAllByType(TouchableOpacity)).toHaveLength(0);
  expect(JSON.stringify(tree.toJSON())).toContain('첫 화면');
});

test('상위가 display:none 이라 0 크기가 와도 페이지를 내리지 않는다', async () => {
  const tree = await render(<SwipeTabs tabs={TABS} />);
  await layout(tree);
  await press(tree, 1);

  const pager = tree.root.findAll(
    n => typeof n.type === 'string' && !!n.props.onLayout && !n.props.onMoveShouldSetResponder,
  )[0];
  await ReactTestRenderer.act(() => {
    pager.props.onLayout({ nativeEvent: { layout: { width: 0, height: 0 } } });
  });

  expect(JSON.stringify(tree.toJSON())).toContain('둘째 화면');
  expect(offsetX(tree)).toBe(300);
});

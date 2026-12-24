import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import DecodeText from './DecodeText';
import { COLORS, FONTS, SPACING } from '@/theme';

export interface SwipeTab {
  key: string;
  label: string;
  render: () => React.ReactNode;
  /** 처음 활성화될 때까지 마운트를 미룸. 한 번 마운트되면 계속 유지(음악 재생 유지 등). */
  lazy?: boolean;
  /**
   * 페이지 내부가 가로 제스처를 직접 써야 할 때(WebView 등) true.
   * 이 탭이 활성일 땐 페이저 스와이프를 끄고, 상단 탭 바 스와이프/탭으로만 전환한다.
   */
  capturesHorizontalGestures?: boolean;
  /** 탭 라벨 옆에 붙는 상태 표시(재생 중 이퀄라이저 등). 스스로 스토어를 구독한다. */
  Badge?: React.ComponentType;
}

interface Props {
  tabs: SwipeTab[];
  initialIndex?: number;
  /** 숫자가 바뀔 때(와 처음 마운트할 때) 그 탭으로 이동. 고정하지 않아 이후 스와이프는 자유. */
  index?: number;
  /** 현재 탭이 바뀔 때마다 한 번. 처음 마운트할 때는 부르지 않는다. */
  onIndexChange?: (index: number) => void;
  hideTabBar?: boolean;
}

const SWIPE_THRESHOLD = 30;

export default function SwipeTabsPanel({
  tabs,
  initialIndex = 0,
  index: requestedIndex,
  onIndexChange,
  hideTabBar,
}: Props) {
  const scrollRef = useRef<ScrollView>(null);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const clamp = useCallback(
    (i: number) => Math.max(0, Math.min(tabs.length - 1, i)),
    [tabs.length],
  );
  const [index, setIndex] = useState(() =>
    typeof requestedIndex === 'number' ? clamp(requestedIndex) : initialIndex,
  );
  const [mounted, setMounted] = useState<Set<number>>(
    () => new Set(tabs.map((t, i) => (!t.lazy || i === index ? i : -1)).filter(i => i >= 0)),
  );

  const goTo = useCallback(
    (next: number, animated = true) => {
      const clamped = clamp(next);
      setIndex(clamped);
      setMounted(prev => (prev.has(clamped) ? prev : new Set(prev).add(clamped)));
      if (width > 0) scrollRef.current?.scrollTo({ x: clamped * width, animated });
    },
    [clamp, width],
  );

  // 레이아웃 폭이 바뀌면 현재 페이지 위치 재정렬
  useEffect(() => {
    if (width > 0) scrollRef.current?.scrollTo({ x: index * width, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width]);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    const h = Math.round(e.nativeEvent.layout.height);
    // 상위가 display:none 이면 0 이 온다 — 그대로 두지 않으면 페이지(WebView)가 내려간다
    if (w > 0 && w !== width) setWidth(w);
    if (h > 0 && h !== height) setHeight(h);
  };

  // 손으로 페이지를 끌었을 때만 스크롤 위치로 탭을 정한다. 탭·밀기로 옮기는 중에 끊긴
  // 스크롤이 옛 위치를 알려 와도, 방금 고른 탭을 되돌리지 않고 그 탭 자리로 다시 맞춘다.
  const dragging = useRef(false);
  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width <= 0) return;
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (!dragging.current) {
      if (next !== index) scrollRef.current?.scrollTo({ x: index * width, animated: false });
      return;
    }
    dragging.current = false;
    if (next !== index) goTo(next, false);
  };

  // 탭 바 위에서의 가로 스와이프 → 탭 전환 (WebView 탭에서도 항상 동작)
  const indexRef = useRef(index);
  indexRef.current = index;
  const goToRef = useRef(goTo);
  goToRef.current = goTo;
  const tabBarPan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderRelease: (_, g) => {
        if (g.dx <= -SWIPE_THRESHOLD) goToRef.current(indexRef.current + 1);
        else if (g.dx >= SWIPE_THRESHOLD) goToRef.current(indexRef.current - 1);
      },
    }),
  ).current;

  // index 가 바뀔 때만 이동 (같은 값으로 다시 그려도 사용자가 넘긴 탭을 되돌리지 않음)
  useEffect(() => {
    if (typeof requestedIndex === 'number') goToRef.current(requestedIndex);
  }, [requestedIndex]);

  const reportedIndex = useRef(index);
  useEffect(() => {
    if (reportedIndex.current === index) return;
    reportedIndex.current = index;
    onIndexChange?.(index);
  }, [index, onIndexChange]);

  // 가로 제스처를 쓰는 탭(WebView)에서도 옆 탭으로 넘어갈 수 있게, 보이지 않는 가장자리 띠를 둔다.
  // 띠에서 시작해 옆으로 밀면(탭 줄과 같은 제스처) 옆 탭으로 간다.
  const edgeHandles = !hideTabBar && !!tabs[index]?.capturesHorizontalGestures;

  const pagerSwipeEnabled = !tabs[index]?.capturesHorizontalGestures;

  return (
    <View style={styles.root}>
      {!hideTabBar && (
        <View style={styles.tabBar} {...tabBarPan.panHandlers}>
          {tabs.map((t, i) => {
            const active = i === index;
            return (
              <TouchableOpacity
                key={t.key}
                style={[styles.tab, active && styles.tabActive]}
                onPress={() => goTo(i)}
              >
                <DecodeText
                  style={[styles.tabText, active && styles.tabTextActive]}
                  numberOfLines={1}
                  duration={400}
                >
                  {active ? `▸ ${t.label}` : t.label}
                </DecodeText>
                {t.Badge ? <t.Badge /> : null}
              </TouchableOpacity>
            );
          })}
          <View style={styles.dots}>
            {tabs.map((t, i) => (
              <View key={t.key} style={[styles.dot, i === index && styles.dotActive]} />
            ))}
          </View>
        </View>
      )}

      <View style={styles.pagerWrap} onLayout={onLayout}>
        {width > 0 && (
          <ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            scrollEnabled={pagerSwipeEnabled}
            showsHorizontalScrollIndicator={false}
            onScrollBeginDrag={() => {
              dragging.current = true;
            }}
            onMomentumScrollEnd={onMomentumEnd}
            contentOffset={{ x: index * width, y: 0 }}
            // 폭이 바뀌면(미디어 전체화면 전환 등) 현재 탭 위치로 다시 맞춘다
            onContentSizeChange={() =>
              scrollRef.current?.scrollTo({ x: index * width, animated: false })
            }
            keyboardShouldPersistTaps="handled"
          >
            {tabs.map((t, i) => (
              <View key={t.key} style={{ width, height }}>
                {mounted.has(i) ? t.render() : null}
              </View>
            ))}
          </ScrollView>
        )}
        {edgeHandles && index > 0 && (
          <View
            testID="swipe-edge-prev"
            collapsable={false}
            style={[styles.edge, styles.edgePrev]}
            {...tabBarPan.panHandlers}
          >
            <TouchableOpacity style={styles.edgeTouch} activeOpacity={1} />
          </View>
        )}
        {edgeHandles && index < tabs.length - 1 && (
          <View
            testID="swipe-edge-next"
            collapsable={false}
            style={[styles.edge, styles.edgeNext]}
            {...tabBarPan.panHandlers}
          >
            <TouchableOpacity style={styles.edgeTouch} activeOpacity={1} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    marginBottom: SPACING.xs,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.borderDim,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    backgroundColor: COLORS.panel,
  },
  tabActive: {
    borderColor: COLORS.border,
    backgroundColor: 'rgba(0,255,65,0.08)',
  },
  tabText: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs,
    color: COLORS.greenDim,
    letterSpacing: 1,
  },
  tabTextActive: { color: COLORS.greenBright, fontWeight: '700' },
  dots: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end', gap: 4, paddingRight: 2 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: COLORS.greenFaint },
  dotActive: { backgroundColor: COLORS.greenBright },
  pagerWrap: { flex: 1 },
  edge: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 36,
  },
  edgeTouch: { flex: 1 },
  edgePrev: { left: 0 },
  edgeNext: { right: 0 },
});

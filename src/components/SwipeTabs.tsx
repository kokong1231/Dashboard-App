import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { COLORS, FONTS, RADIUS, SPACING } from '@/theme';

export interface SwipeTab {
  key: string;
  label: string;
  render: () => React.ReactNode;
  /** 처음 열릴 때 마운트하고, 그 뒤로는 계속 유지(재생 유지) */
  lazy?: boolean;
  /** WebView 처럼 가로 제스처를 직접 쓰는 탭 — 활성일 때 페이저 스와이프를 끈다 */
  capturesHorizontalGestures?: boolean;
  /** 라벨 옆 상태 표시(재생 중 이퀄라이저 등) */
  Badge?: React.ComponentType;
}

const SWIPE_THRESHOLD = 30;

/** 세그먼트 탭 + 좌우 스와이프 페이저 */
export default function SwipeTabs({
  tabs,
  initialIndex = 0,
  index: requestedIndex,
  onIndexChange,
  hideTabBar = false,
}: {
  tabs: SwipeTab[];
  initialIndex?: number;
  /** 값이 바뀔 때 그 탭으로 이동. 그 뒤의 조작은 막지 않는다 */
  index?: number;
  /** 현재 탭이 바뀔 때마다 한 번 (처음 마운트는 제외) */
  onIndexChange?: (index: number) => void;
  hideTabBar?: boolean;
}) {
  const clamp = (i: number) => Math.max(0, Math.min(tabs.length - 1, i));
  // 처음부터 요청한 탭에서 시작한다 (이동 애니메이션·알림 없음)
  const [startIndex] = useState(() =>
    typeof requestedIndex === 'number' ? clamp(requestedIndex) : initialIndex,
  );
  const scrollRef = useRef<ScrollView>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [barW, setBarW] = useState(0);
  const [index, setIndex] = useState(startIndex);
  const [mounted, setMounted] = useState<Set<number>>(
    () => new Set(tabs.map((t, i) => (!t.lazy || i === startIndex ? i : -1)).filter(i => i >= 0)),
  );

  const pill = useSharedValue(startIndex);
  useEffect(() => {
    pill.value = withSpring(index, { damping: 18, stiffness: 180 });
  }, [index, pill]);
  const segW = barW > 0 ? (barW - 6) / tabs.length : 0;
  const pillStyle = useAnimatedStyle(() => ({
    width: segW,
    transform: [{ translateX: pill.value * segW }],
  }));

  const reported = useRef(index);
  useEffect(() => {
    if (reported.current === index) return;
    reported.current = index;
    onIndexChange?.(index);
  }, [index, onIndexChange]);

  const goTo = useCallback(
    (next: number, animated = true) => {
      const c = Math.max(0, Math.min(tabs.length - 1, next));
      setIndex(c);
      setMounted(prev => (prev.has(c) ? prev : new Set(prev).add(c)));
      if (size.w > 0) scrollRef.current?.scrollTo({ x: c * size.w, animated });
    },
    [tabs.length, size.w],
  );

  useEffect(() => {
    if (size.w > 0) scrollRef.current?.scrollTo({ x: index * size.w, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w]);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    const h = Math.round(e.nativeEvent.layout.height);
    // 상위가 display:none 이면 0 이 온다 — 반영하면 페이지(WebView)가 내려간다
    if (w <= 0 || h <= 0) return;
    if (w !== size.w || h !== size.h) setSize({ w, h });
  };

  // 손으로 페이지를 끌었을 때만 스크롤 위치로 탭을 정한다. 탭·밀기로 옮기는 중에 끊긴
  // 스크롤이 옛 위치를 알려 와도, 방금 고른 탭을 되돌리지 않고 그 탭 자리로 다시 맞춘다.
  const dragging = useRef(false);
  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (size.w <= 0) return;
    const next = Math.round(e.nativeEvent.contentOffset.x / size.w);
    if (!dragging.current) {
      if (next !== index) scrollRef.current?.scrollTo({ x: index * size.w, animated: false });
      return;
    }
    dragging.current = false;
    if (next !== index) goTo(next, false);
  };

  // 탭 바 위 가로 스와이프로도 전환 (WebView 탭에서도 동작)
  const indexRef = useRef(index);
  const goToRef = useRef(goTo);
  useEffect(() => {
    indexRef.current = index;
    goToRef.current = goTo;
  }, [index, goTo]);
  useEffect(() => {
    if (typeof requestedIndex === 'number') goToRef.current(requestedIndex);
  }, [requestedIndex]);
  // eslint-disable-next-line react-hooks/refs -- 핸들러는 렌더가 아니라 제스처 시점에만 ref 를 읽는다
  const [barPan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderRelease: (_, g) => {
        if (g.dx <= -SWIPE_THRESHOLD) goToRef.current(indexRef.current + 1);
        else if (g.dx >= SWIPE_THRESHOLD) goToRef.current(indexRef.current - 1);
      },
    }),
  );

  // 가로 제스처를 쓰는 탭(WebView)에서도 옆 탭으로 넘어갈 수 있게, 보이지 않는 가장자리 띠를 둔다.
  // 띠에서 시작해 옆으로 밀면(탭 줄과 같은 제스처) 옆 탭으로 간다.
  const edgeHandles = !hideTabBar && !!tabs[index]?.capturesHorizontalGestures;

  return (
    <View style={styles.root}>
      {!hideTabBar && (
        <View
          style={styles.bar}
          onLayout={e => setBarW(e.nativeEvent.layout.width)}
          {...barPan.panHandlers}
        >
          {segW > 0 && <Animated.View style={[styles.pill, pillStyle]} />}
          {tabs.map((t, i) => (
            <TouchableOpacity
              key={t.key}
              style={styles.seg}
              onPress={() => goTo(i)}
              activeOpacity={0.8}
            >
              <Text style={[styles.segText, i === index && styles.segTextActive]}>{t.label}</Text>
              {t.Badge ? <t.Badge /> : null}
            </TouchableOpacity>
          ))}
        </View>
      )}

      <View style={styles.pager} onLayout={onLayout}>
        {size.w > 0 && (
          <ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            scrollEnabled={!tabs[index]?.capturesHorizontalGestures}
            showsHorizontalScrollIndicator={false}
            onScrollBeginDrag={() => {
              dragging.current = true;
            }}
            onMomentumScrollEnd={onMomentumEnd}
            contentOffset={{ x: index * size.w, y: 0 }}
            // 폭이 바뀌면(미디어 전체화면 전환 등) 현재 탭 위치로 다시 맞춘다
            onContentSizeChange={() =>
              scrollRef.current?.scrollTo({ x: index * size.w, animated: false })
            }
            keyboardShouldPersistTaps="handled"
          >
            {tabs.map((t, i) => (
              <View key={t.key} style={{ width: size.w, height: size.h }}>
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
            {...barPan.panHandlers}
          >
            <TouchableOpacity style={styles.edgeTouch} activeOpacity={1} />
          </View>
        )}
        {edgeHandles && index < tabs.length - 1 && (
          <View
            testID="swipe-edge-next"
            collapsable={false}
            style={[styles.edge, styles.edgeNext]}
            {...barPan.panHandlers}
          >
            <TouchableOpacity style={styles.edgeTouch} activeOpacity={1} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, gap: SPACING.sm },
  bar: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pill: {
    position: 'absolute',
    top: 3,
    bottom: 3,
    left: 3,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.primary,
    shadowColor: COLORS.primary,
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 4,
  },
  seg: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  segText: {
    fontFamily: FONTS.sansMedium,
    fontSize: FONTS.sizes.xs,
    color: COLORS.textHint,
    fontWeight: '600',
  },
  segTextActive: { color: COLORS.textOnPrimary },
  pager: { flex: 1 },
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

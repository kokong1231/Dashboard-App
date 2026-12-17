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
}: {
  tabs: SwipeTab[];
  initialIndex?: number;
}) {
  const scrollRef = useRef<ScrollView>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [barW, setBarW] = useState(0);
  const [index, setIndex] = useState(initialIndex);
  const [mounted, setMounted] = useState<Set<number>>(
    () => new Set(tabs.map((t, i) => (!t.lazy || i === initialIndex ? i : -1)).filter(i => i >= 0)),
  );

  const pill = useSharedValue(initialIndex);
  useEffect(() => {
    pill.value = withSpring(index, { damping: 18, stiffness: 180 });
  }, [index, pill]);
  const segW = barW > 0 ? (barW - 6) / tabs.length : 0;
  const pillStyle = useAnimatedStyle(() => ({
    width: segW,
    transform: [{ translateX: pill.value * segW }],
  }));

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
    if (w !== size.w || h !== size.h) setSize({ w, h });
  };

  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (size.w <= 0) return;
    const next = Math.round(e.nativeEvent.contentOffset.x / size.w);
    if (next !== index) goTo(next, false);
  };

  // 탭 바 위 가로 스와이프로도 전환 (WebView 탭에서도 동작)
  const indexRef = useRef(index);
  const goToRef = useRef(goTo);
  useEffect(() => {
    indexRef.current = index;
    goToRef.current = goTo;
  }, [index, goTo]);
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

  return (
    <View style={styles.root}>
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

      <View style={styles.pager} onLayout={onLayout}>
        {size.w > 0 && (
          <ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            scrollEnabled={!tabs[index]?.capturesHorizontalGestures}
            showsHorizontalScrollIndicator={false}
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
});

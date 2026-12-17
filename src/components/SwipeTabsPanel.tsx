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
}

const SWIPE_THRESHOLD = 30;

export default function SwipeTabsPanel({ tabs, initialIndex = 0 }: Props) {
  const scrollRef = useRef<ScrollView>(null);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const [index, setIndex] = useState(initialIndex);
  const [mounted, setMounted] = useState<Set<number>>(
    () => new Set(tabs.map((t, i) => (!t.lazy || i === initialIndex ? i : -1)).filter(i => i >= 0)),
  );

  const goTo = useCallback(
    (next: number, animated = true) => {
      const clamped = Math.max(0, Math.min(tabs.length - 1, next));
      setIndex(clamped);
      setMounted(prev => (prev.has(clamped) ? prev : new Set(prev).add(clamped)));
      if (width > 0) scrollRef.current?.scrollTo({ x: clamped * width, animated });
    },
    [tabs.length, width],
  );

  // 레이아웃 폭이 바뀌면 현재 페이지 위치 재정렬
  useEffect(() => {
    if (width > 0) scrollRef.current?.scrollTo({ x: index * width, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width]);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    const h = Math.round(e.nativeEvent.layout.height);
    if (w !== width) setWidth(w);
    if (h !== height) setHeight(h);
  };

  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width <= 0) return;
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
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

  const pagerSwipeEnabled = !tabs[index]?.capturesHorizontalGestures;

  return (
    <View style={styles.root}>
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

      <View style={styles.pagerWrap} onLayout={onLayout}>
        {width > 0 && (
          <ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            scrollEnabled={pagerSwipeEnabled}
            showsHorizontalScrollIndicator={false}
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
});

import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOutUp, ZoomIn } from 'react-native-reanimated';
import { useCrossLinkStore } from '@/store/useCrossLinkStore';
import { COLORS, FONTS, RADIUS, SHADOWS, SPACING } from '@/theme';

const SHOW_MS = 3600;

/** ohs 의 펫이 찾아와 링크가 이어지는 순간 화면 위쪽에 잠깐 뜨는 알림 */
export default function CrossLinkToast() {
  const [key, setKey] = useState<number | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsub = useCrossLinkStore.subscribe((st, prev) => {
      if (st.phase !== 'talk' || prev.phase === 'talk') return;
      setKey(st.key);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setKey(null), SHOW_MS);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (key === null) return null;
  return (
    <View style={styles.wrap} pointerEvents="none">
      <Animated.View
        key={key}
        entering={ZoomIn.springify().damping(13)}
        exiting={FadeOutUp.duration(260)}
        style={styles.pill}
      >
        <Text style={styles.icon}>🛸</Text>
        <View>
          <Text style={styles.title}>Ohs의 펫이 찾아왔어요!</Text>
          <Text style={styles.sub}>몽글이와 둘의 취향 궁합을 함께 쓰는 중</Text>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', paddingTop: 72 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
    ...SHADOWS.elevated,
  },
  icon: { fontSize: FONTS.sizes.xl },
  title: {
    fontFamily: FONTS.sansMedium,
    fontSize: FONTS.sizes.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  sub: { fontFamily: FONTS.sans, fontSize: FONTS.sizes.xs - 1, color: COLORS.primaryLighter },
});

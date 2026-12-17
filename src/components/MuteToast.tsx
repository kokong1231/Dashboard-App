import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOut, ZoomIn } from 'react-native-reanimated';
import { useMediaStore } from '@/store/useMediaStore';
import { COLORS, FONTS, RADIUS, SHADOWS, SPACING } from '@/theme';

/** 음소거가 바뀔 때 화면 가운데 잠깐 뜨는 알림 */
export default function MuteToast() {
  const [shown, setShown] = useState<boolean | null>(null);

  // 스토어 구독으로 음소거 변화만 감지 (첫 렌더에는 띄우지 않음)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsub = useMediaStore.subscribe((st, prev) => {
      if (st.muted === prev.muted) return;
      setShown(st.muted);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setShown(null), 1400);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (shown === null) return null;
  return (
    <View style={styles.wrap} pointerEvents="none">
      <Animated.View
        key={String(shown)}
        entering={ZoomIn.springify().damping(14)}
        exiting={FadeOut.duration(250)}
        style={styles.pill}
      >
        <Text style={styles.icon}>{shown ? '🔇' : '🔊'}</Text>
        <Text style={styles.text}>{shown ? '음소거 켜짐' : '음소거 해제'}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
    ...SHADOWS.elevated,
  },
  icon: { fontSize: FONTS.sizes.lg },
  text: {
    fontFamily: FONTS.sansMedium,
    fontSize: FONTS.sizes.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
});

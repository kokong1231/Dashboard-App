import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useMediaStore } from '@/store/useMediaStore';
import { COLORS, FONTS, SPACING } from '@/theme';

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
        entering={FadeIn.duration(120)}
        exiting={FadeOut.duration(250)}
        style={styles.box}
      >
        <Text style={[styles.text, shown && { color: COLORS.amber }]}>
          {shown ? '> MEDIA::MUTED  ✋×5' : '> MEDIA::UNMUTED  ✋×5'}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  box: {
    borderWidth: 1,
    borderColor: COLORS.borderBright,
    backgroundColor: 'rgba(0,0,0,0.9)',
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
  },
  text: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.lg,
    color: COLORS.greenBright,
    letterSpacing: 2,
  },
});

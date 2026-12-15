import React, { memo, useEffect } from 'react';
import { StyleProp, StyleSheet, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { COLORS } from '@/theme';

interface GlitchViewProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** 섹션마다 다른 값을 주면 주기·위상·노이즈 위치가 어긋나 동시에 튀지 않는다 */
  seed?: number;
}

const jump = (to: number, ms: number) => withTiming(to, { duration: ms, easing: Easing.linear });

/**
 * 일정 주기로 "치지직" 하고 튀는 섹션 래퍼.
 * 짧은 버스트(약 0.35초) 동안만 프레임이 생성되고 나머지 시간은 완전히 쉰다.
 * transform/opacity만 사용하므로 자식 레이아웃은 건드리지 않는다.
 */
function GlitchView({ children, style, seed = 0 }: GlitchViewProps) {
  const g = useSharedValue(0);

  useEffect(() => {
    const rest = 6000 + ((seed * 2731) % 7000);
    g.value = withDelay(
      2500 + seed * 1100,
      withRepeat(
        withSequence(
          jump(1, 24),
          jump(-0.7, 36),
          jump(0.35, 28),
          jump(0, 24),
          withDelay(110, jump(-1, 24)),
          jump(0.6, 36),
          jump(0, 30),
          withDelay(rest, jump(0, 0)),
        ),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(g);
  }, [g, seed]);

  const bodyStyle = useAnimatedStyle(() => {
    const a = Math.abs(g.value);
    return { opacity: 1 - a * 0.28, transform: [{ translateX: g.value * 5 }] };
  });
  const tearStyle = useAnimatedStyle(() => ({
    opacity: Math.abs(g.value) * 0.6,
    transform: [{ translateX: g.value * -22 }],
  }));
  const bandStyle = useAnimatedStyle(() => ({
    opacity: Math.abs(g.value) * 0.14,
    transform: [{ translateX: g.value * 14 }],
  }));

  const tearTop = `${(seed * 37 + 18) % 80}%` as const;
  const bandTop = `${(seed * 53 + 46) % 85}%` as const;

  return (
    <Animated.View style={[styles.root, style, bodyStyle]}>
      {children}
      <Animated.View style={[styles.tear, { top: tearTop }, tearStyle]} pointerEvents="none" />
      <Animated.View style={[styles.band, { top: bandTop }, bandStyle]} pointerEvents="none" />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { overflow: 'hidden' },
  tear: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: COLORS.glyph,
  },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 14,
    backgroundColor: COLORS.green,
  },
});

export default memo(GlitchView);

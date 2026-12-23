import React, { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { COLORS } from '@/theme';
import { startAmbient } from '@/utils/ambient';

interface Props {
  active: boolean;
  color?: string;
  height?: number;
  barWidth?: number;
  bars?: number;
}

const PATTERNS = [
  [0.35, 1, 0.5, 0.85],
  [0.9, 0.4, 1, 0.3],
  [0.5, 0.75, 0.25, 1],
  [0.7, 0.3, 0.9, 0.55],
];

function Bar({
  i,
  active,
  color,
  height,
  width,
}: {
  i: number;
  active: boolean;
  color: string;
  height: number;
  width: number;
}) {
  const v = useSharedValue(0.25);

  useEffect(() => {
    if (!active) {
      cancelAnimation(v);
      v.value = withTiming(0.2, { duration: 250 });
      return;
    }
    const p = PATTERNS[i % PATTERNS.length];
    const d = 170 + i * 35;
    const ease = Easing.inOut(Easing.quad);
    startAmbient(
      v,
      withDelay(
        i * 90,
        withRepeat(
          withSequence(...p.map(t => withTiming(t, { duration: d, easing: ease }))),
          -1,
          true,
        ),
      ),
    );
    return () => cancelAnimation(v);
  }, [active, i, v]);

  // UI 스레드에서 scaleY 만 바꾼다 (레이아웃 재계산 없음)
  const style = useAnimatedStyle(() => ({ transform: [{ scaleY: v.value }] }));

  return (
    <View style={{ height, width, justifyContent: 'flex-end' }}>
      <Animated.View
        style={[{ height, width, backgroundColor: color, transformOrigin: 'bottom' }, style]}
      />
    </View>
  );
}

/** 재생 중임을 알려주는 작은 이퀄라이저 */
function EqualizerBars({
  active,
  color = COLORS.greenBright,
  height = 11,
  barWidth = 2,
  bars = 4,
}: Props) {
  return (
    <View style={[styles.row, { height }]}>
      {Array.from({ length: bars }).map((_, i) => (
        <Bar key={i} i={i} active={active} color={color} height={height} width={barWidth} />
      ))}
    </View>
  );
}

export default memo(EqualizerBars);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
});

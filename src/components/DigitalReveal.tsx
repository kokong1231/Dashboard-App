import React, { memo, useEffect } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Animated, {
  Easing,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { COLORS } from '@/theme';

const STRIPS = 14;
const DURATION = 640;
const STEPS = 6; // 스트립이 부드럽게가 아니라 계단식으로 줄어든다

// 스트립별 시작 시점(0~0.5) — 위에서 아래 순서가 아니라 뒤섞여 열린다
const OFFSETS = Array.from({ length: STRIPS }, (_, i) => (((i * 7) % STRIPS) / STRIPS) * 0.5);

const Strip = memo(function Strip({ index, p }: { index: number; p: SharedValue<number> }) {
  const offset = OFFSETS[index];
  const style = useAnimatedStyle(() => {
    const t = Math.min(1, Math.max(0, (p.value - offset) / 0.5));
    return { transform: [{ scaleX: 1 - Math.round(t * STEPS) / STEPS }] };
  });
  return (
    <Animated.View style={[styles.strip, index % 2 ? styles.fromRight : styles.fromLeft, style]} />
  );
});

/**
 * 화면 전환 효과. 화면이 포커스를 얻을 때마다 검은 스트립들이 계단식으로
 * 좌우로 걷히고 스캔 라인이 위→아래로 훑는다. 화면 루트의 마지막 자식으로 둔다.
 * 평소에는 scale 0 상태로 대기하므로 비용이 없다.
 */
function DigitalReveal() {
  const { height } = useWindowDimensions();
  // 0 = 완전히 가림, 1 = 완전히 열림
  const p = useSharedValue(0);

  const navigation = useNavigation();

  useEffect(() => {
    const play = () => {
      p.value = 0;
      p.value = withTiming(1, { duration: DURATION, easing: Easing.linear });
    };
    play();
    const offFocus = navigation.addListener('focus', play);
    // 화면을 떠날 때 미리 가려 둬서, 돌아올 때 내용이 먼저 번쩍이지 않게 한다
    const offBlur = navigation.addListener('blur', () => {
      p.value = 0;
    });
    return () => {
      offFocus();
      offBlur();
    };
  }, [navigation, p]);

  const scanStyle = useAnimatedStyle(() => ({
    opacity: p.value >= 1 ? 0 : 0.9 - p.value * 0.6,
    transform: [{ translateY: p.value * height }],
  }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {OFFSETS.map((_, i) => (
        <Strip key={i} index={i} p={p} />
      ))}
      <Animated.View style={[styles.scan, scanStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderDim,
  },
  fromLeft: { transformOrigin: 'left' },
  fromRight: { transformOrigin: 'right' },
  scan: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: COLORS.glyph,
  },
});

export default memo(DigitalReveal);

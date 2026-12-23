import React, { memo, useEffect } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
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
import { startAmbient } from '@/utils/ambient';

const SWEEP_MS = 5200;
const REST_MS = 6800;
const BEAM_H = 36;

/**
 * 화면을 위→아래로 훑는 희미한 CRT 스캔 빔.
 * transform만 쓰는 뷰 하나이고, 스윕 사이에는 쉬어서 프레임 생성을 줄인다.
 */
function ScanBeam() {
  const { height } = useWindowDimensions();
  const p = useSharedValue(0);

  useEffect(() => {
    startAmbient(
      p,
      withRepeat(
        withSequence(
          withTiming(1, { duration: SWEEP_MS, easing: Easing.linear }),
          withDelay(REST_MS, withTiming(0, { duration: 0 })),
        ),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(p);
  }, [p]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: p.value * (height + BEAM_H) - BEAM_H }],
  }));

  return (
    <Animated.View style={[styles.beam, style]} pointerEvents="none">
      <View style={styles.haze} />
      <View style={styles.line} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  beam: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: BEAM_H,
  },
  haze: {
    flex: 1,
    backgroundColor: COLORS.green,
    opacity: 0.018,
  },
  line: {
    height: 1,
    backgroundColor: COLORS.green,
    opacity: 0.12,
  },
});

export default memo(ScanBeam);

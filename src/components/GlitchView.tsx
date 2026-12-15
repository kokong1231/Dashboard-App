import React, { memo, useEffect, useState } from 'react';
import { LayoutChangeEvent, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { COLORS } from '@/theme';

// 512px 타일(@2x → 256dp). 대부분 투명하고 밝은/어두운 입자와 가로 긁힘이 섞여 있다.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const NOISE = require('../assets/noise.png');
const TILE = 256;

const BURST_MS = 620;
// 버스트 동안 노이즈가 바뀌는 횟수 (≈ 30fps 방송 화면처럼 뚝뚝 끊기게)
const FRAMES = 19;
const ROLL_H = 46;

interface GlitchViewProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** 섹션마다 다른 값을 주면 주기·위상이 어긋나 동시에 튀지 않는다 */
  seed?: number;
}

/** 프레임 번호 k와 salt로 만드는 결정적 난수 (0~1) */
function rand(k: number, salt: number): number {
  'worklet';
  const v = Math.sin(k * 12.9898 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * 일정 주기로 수신 불량 TV처럼 "치지직" 하는 섹션 래퍼.
 *
 * 버스트(약 0.6초) 동안:
 *  - 스태틱 노이즈 타일이 프레임마다 다른 위치로 튀며 화면을 덮고
 *  - 밝은 롤링 바가 위→아래로 흘러내리고
 *  - 수평 찢김 줄이 무작위 높이에 번쩍이며
 *  - 본문이 좌우로 밀리고(수평 동기 흔들림) 밝기가 출렁인다.
 * 버스트 사이에는 값이 고정되어 프레임을 전혀 만들지 않는다.
 */
function GlitchView({ children, style, seed = 0 }: GlitchViewProps) {
  const [height, setHeight] = useState(0);
  // 0→1 = 버스트 진행도. 0 또는 1에 머무는 동안은 꺼진 상태.
  const t = useSharedValue(0);

  useEffect(() => {
    const rest = 6500 + ((seed * 2731) % 7000);
    t.value = withDelay(
      2500 + seed * 1100,
      withRepeat(
        withSequence(
          withTiming(1, { duration: BURST_MS, easing: Easing.linear }),
          withDelay(rest, withTiming(0, { duration: 0 })),
        ),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(t);
  }, [t, seed]);

  // 프레임 번호(정수)와 세기 — 프레임이 바뀔 때만 아래 스타일들이 다시 계산된다
  const frame = useDerivedValue(() => {
    const on = t.value > 0 && t.value < 1;
    return on ? Math.floor(t.value * FRAMES) + 1 + seed * 31 : 0;
  });

  const bodyStyle = useAnimatedStyle(() => {
    const k = frame.value;
    if (k === 0) return { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }] };
    const e = Math.sin(Math.PI * t.value); // 버스트 중앙에서 가장 강함
    const slip = rand(k, 3) > 0.82 ? (rand(k, 4) - 0.5) * 10 : 0; // 가끔 수직 동기가 풀림
    return {
      opacity: 1 - e * 0.38 * rand(k, 2),
      transform: [{ translateX: (rand(k, 1) - 0.5) * 14 * e }, { translateY: slip }],
    };
  });

  const noiseStyle = useAnimatedStyle(() => {
    const k = frame.value;
    if (k === 0) return { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }] };
    const e = Math.sin(Math.PI * t.value);
    return {
      opacity: 0.16 + e * (0.3 + rand(k, 7) * 0.22),
      transform: [{ translateX: -rand(k, 5) * TILE }, { translateY: -rand(k, 6) * TILE }],
    };
  });

  const rollStyle = useAnimatedStyle(() => {
    const k = frame.value;
    if (k === 0) return { opacity: 0, transform: [{ translateY: 0 }] };
    return {
      opacity: 0.35 + rand(k, 8) * 0.45,
      transform: [{ translateY: t.value * (height + ROLL_H) - ROLL_H }],
    };
  });

  const tearAStyle = useAnimatedStyle(() => {
    const k = frame.value;
    if (k === 0) return { opacity: 0, transform: [{ translateY: 0 }, { translateX: 0 }] };
    return {
      opacity: rand(k, 9) > 0.35 ? 0.75 : 0,
      transform: [{ translateY: rand(k, 10) * height }, { translateX: (rand(k, 11) - 0.5) * 60 }],
    };
  });

  const tearBStyle = useAnimatedStyle(() => {
    const k = frame.value;
    if (k === 0) return { opacity: 0, transform: [{ translateY: 0 }, { translateX: 0 }] };
    return {
      opacity: rand(k, 12) > 0.5 ? 0.5 : 0,
      transform: [{ translateY: rand(k, 13) * height }, { translateX: (rand(k, 14) - 0.5) * 90 }],
    };
  });

  const onLayout = (e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    if (h !== height) setHeight(h);
  };

  return (
    <Animated.View style={[styles.root, style, bodyStyle]} onLayout={onLayout}>
      {children}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Animated.Image
          source={NOISE}
          resizeMode="repeat"
          fadeDuration={0}
          style={[styles.noise, noiseStyle]}
        />
        <Animated.View style={[styles.roll, rollStyle]} />
        <Animated.View style={[styles.tear, styles.tearA, tearAStyle]} />
        <Animated.View style={[styles.tear, styles.tearB, tearBStyle]} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { overflow: 'hidden' },
  // 타일 한 장만큼 크게 깔아 두고 그 범위 안에서 위치를 튀긴다
  noise: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: -TILE,
    bottom: -TILE,
    width: undefined,
    height: undefined,
  },
  roll: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: ROLL_H,
    backgroundColor: 'rgba(216, 255, 228, 0.09)',
    borderTopWidth: 1,
    borderBottomWidth: 2,
    borderColor: 'rgba(216, 255, 228, 0.35)',
  },
  tear: {
    position: 'absolute',
    top: 0,
    left: -60,
    right: -60,
  },
  tearA: { height: 2, backgroundColor: COLORS.glyph },
  tearB: { height: 5, backgroundColor: COLORS.green },
});

export default memo(GlitchView);

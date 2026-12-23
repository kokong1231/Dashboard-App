import React, { memo, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { FALL_COLORS, FallKind, petalShape, Radii, seeded } from '@/utils/season';

/**
 * 섹션 위로 계절에 맞는 것이 끊임없이 내린다.
 * 눈은 살랑살랑, 비는 빗줄기로 빠르게, 꽃잎·나뭇잎은 빙글빙글 뒤집히며.
 * 개수가 고정된 입자를 UI 스레드에서 반복시켜 JS 부담이 없다.
 */

const COUNT: Record<FallKind, number> = { snow: 14, rain: 18, petal: 7, leaf: 8, green: 7 };

interface FallSpec {
  x: number;
  dur: number;
  delay: number;
  sway: number;
  turns: number;
  spin: number;
  width: number;
  height: number;
  radii: Radii;
  color: string;
  alpha: number;
  flip: boolean;
  /** 빗줄기 기울기 — 떨어지는 동안 옆으로 밀리는 비율 */
  drift: number;
}

function makeSpec(kind: FallKind, seed: number, index: number, w: number, h: number): FallSpec {
  const r = seeded(seed * 31 + index * 7 + kind.length * 13);
  const colors = FALL_COLORS[kind];
  const color = colors[Math.floor(r() * colors.length)];
  if (kind === 'rain') {
    return {
      x: r() * (w + h * 0.14),
      dur: 650 + r() * 500,
      delay: r() * 1200,
      sway: 0,
      turns: 0,
      spin: 0,
      width: 1.5,
      height: 9 + r() * 7,
      radii: [1, 1, 1, 1],
      color,
      alpha: 0.35 + r() * 0.3,
      flip: false,
      drift: 0.14,
    };
  }
  if (kind === 'snow') {
    const s = 3 + r() * 4;
    return {
      x: r() * w,
      dur: 5000 + r() * 5000,
      delay: r() * 7000,
      sway: 6 + r() * 12,
      turns: 1 + r() * 2,
      spin: 0,
      width: s,
      height: s,
      radii: [s, s, s, s],
      color,
      alpha: 0.6 + r() * 0.35,
      flip: false,
      drift: 0,
    };
  }
  const shape = petalShape(r, kind === 'petal' ? 5 : 7);
  return {
    x: r() * w,
    dur: 7000 + r() * 6000,
    delay: r() * 8000,
    sway: 8 + r() * 16,
    turns: 1 + r() * 1.5,
    spin: (r() < 0.5 ? -1 : 1) * (240 + r() * 400),
    width: shape.size,
    height: shape.len,
    radii: shape.radii,
    color,
    alpha: 0.8,
    flip: true,
    drift: 0,
  };
}

function Faller({
  kind,
  index,
  seed,
  w,
  h,
}: {
  kind: FallKind;
  index: number;
  seed: number;
  w: number;
  h: number;
}) {
  const spec = useMemo(() => makeSpec(kind, seed, index, w, h), [kind, seed, index, w, h]);
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(0);
    t.set(
      withDelay(
        spec.delay,
        withRepeat(withTiming(1, { duration: spec.dur, easing: Easing.linear }), -1, false),
      ),
    );
    return () => cancelAnimation(t);
  }, [spec, t]);

  const style = useAnimatedStyle(() => {
    const v = t.value;
    // 위에서 스르륵 나타나 바닥(더미)에 닿으며 사라진다
    const edge = Math.min(1, v * 10, (1 - v) * 14);
    return {
      opacity: edge * spec.alpha,
      transform: [
        { translateY: -spec.height - 4 + v * (h + spec.height) },
        {
          translateX: Math.sin(v * Math.PI * 2 * spec.turns) * spec.sway - v * h * spec.drift,
        },
        { rotate: `${spec.drift ? 8 : v * spec.spin}deg` },
        { scaleX: spec.flip ? 0.55 + 0.45 * Math.abs(Math.cos(v * Math.PI * 3)) : 1 },
      ],
    };
  });

  return (
    <Animated.View
      style={[
        styles.item,
        {
          left: spec.x,
          width: spec.width,
          height: spec.height,
          borderTopLeftRadius: spec.radii[0],
          borderTopRightRadius: spec.radii[1],
          borderBottomRightRadius: spec.radii[2],
          borderBottomLeftRadius: spec.radii[3],
          backgroundColor: spec.color,
        },
        style,
      ]}
    />
  );
}

function SeasonFall({ seed, kind }: { seed: number; kind: FallKind }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const { w, h } = size;
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={e => {
        const { width, height } = e.nativeEvent.layout;
        setSize(p => (p.w === width && p.h === height ? p : { w: width, h: height }));
      }}
    >
      {w > 0 &&
        Array.from({ length: COUNT[kind] }, (_, i) => (
          <Faller key={`${kind}-${i}`} kind={kind} index={i} seed={seed} w={w} h={h} />
        ))}
    </View>
  );
}

export default memo(SeasonFall);

const styles = StyleSheet.create({
  item: { position: 'absolute', top: 0, opacity: 0 },
});

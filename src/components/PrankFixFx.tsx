import React, { memo, useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  SharedValue,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

/** 렌더 중엔 Math.random 대신 고정 시드 난수 (크기별로 같은 배치) */
function seeded(seed: number) {
  let v = (Math.floor(seed) * 9301 + 49297) % 233280;
  return () => {
    v = (v * 9301 + 49297) % 233280;
    return v / 233280;
  };
}

// ── 수습 연출 (jin 몽글이) ───────────────────────────────────────────────────
// 장난을 당한 섹션을 자연의 힘으로 정리하는 동안: 꽃바람이 잎과 꽃잎을 싣고 훑고
// 지나가고, 물방울이 톡톡 떨어지며, 바닥에서 새싹이 쑥쑥 자라 올라온다.

const WIND_MS = 2200;
const WIND = ['🍃', '🌸', '🍃', '💮', '🌿', '🍃'];

function Flyer({
  ch,
  y,
  w,
  size,
  phase,
  clk,
}: {
  ch: string;
  y: number;
  w: number;
  size: number;
  phase: number;
  clk: SharedValue<number>;
}) {
  const st = useAnimatedStyle(() => {
    const f = (clk.value + phase) % 1;
    const t = f * Math.PI * 2;
    return {
      opacity: Math.sin(f * Math.PI),
      transform: [
        { translateX: f * (w + size * 2) - size },
        { translateY: Math.sin(t * 2 + phase * 6) * 10 },
        { rotate: `${f * 540}deg` },
      ],
    };
  });
  return <Animated.Text style={[styles.abs, { top: y, fontSize: size }, st]}>{ch}</Animated.Text>;
}

function Drop({
  x,
  h,
  phase,
  clk,
}: {
  x: number;
  h: number;
  phase: number;
  clk: SharedValue<number>;
}) {
  const st = useAnimatedStyle(() => {
    const f = (clk.value * 1.6 + phase) % 1;
    return { opacity: 1 - f, transform: [{ translateY: f * h * 0.9 }] };
  });
  return <Animated.Text style={[styles.abs, styles.drop, { left: x }, st]}>💧</Animated.Text>;
}

function Sprout({
  x,
  size,
  at,
  grow,
}: {
  x: number;
  size: number;
  at: number;
  grow: SharedValue<number>;
}) {
  const st = useAnimatedStyle(() => {
    const k = Math.max(0, Math.min(1, (grow.value - at) / 0.25));
    return {
      opacity: k,
      transform: [{ translateY: (1 - k) * size * 0.6 }, { scale: 0.3 + 0.7 * k }],
    };
  });
  return (
    <Animated.Text style={[styles.sprout, { left: x, fontSize: size }, st]}>
      {at > 0.5 ? '🌷' : '🌱'}
    </Animated.Text>
  );
}

function NatureFixFx({ w, h, ms }: { w: number; h: number; ms: number }) {
  const clk = useSharedValue(0);
  const grow = useSharedValue(0);
  const on = useSharedValue(0);
  useEffect(() => {
    on.set(withTiming(1, { duration: 250 }));
    clk.set(withRepeat(withTiming(1, { duration: WIND_MS, easing: Easing.linear }), -1, false));
    grow.set(
      withTiming(1, { duration: Math.max(1000, ms * 0.9), easing: Easing.out(Easing.quad) }),
    );
    return () => {
      cancelAnimation(clk);
      cancelAnimation(grow);
    };
  }, [clk, grow, on, ms]);

  const items = useMemo(() => {
    const rnd = seeded(w * 7 + h * 3);
    const size = Math.max(9, Math.min(22, Math.min(w, h) * 0.12));
    const nFly = Math.max(4, Math.min(10, Math.round(w / 50)));
    const nDrop = Math.max(2, Math.min(6, Math.round(w / 90)));
    const nSprout = Math.max(3, Math.min(9, Math.round(w / 45)));
    return {
      fly: Array.from({ length: nFly }, (_, i) => ({
        ch: WIND[i % WIND.length],
        y: (0.1 + rnd() * 0.75) * h,
        size: size * (0.8 + rnd() * 0.5),
        phase: i / nFly + rnd() * 0.1,
      })),
      drops: Array.from({ length: nDrop }, () => ({
        x: rnd() * (w - 10),
        phase: rnd(),
      })),
      sprouts: Array.from({ length: nSprout }, (_, i) => ({
        x: ((i + 0.2 + rnd() * 0.6) / nSprout) * w - size / 2,
        size: size * (0.9 + rnd() * 0.4),
        at: rnd() * 0.7,
      })),
    };
  }, [w, h]);

  const root = useAnimatedStyle(() => ({ opacity: on.value }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.clip, root]} pointerEvents="none">
      <View style={[StyleSheet.absoluteFill, styles.tint]} />
      {items.drops.map((d, i) => (
        <Drop key={`d${i}`} clk={clk} h={h} {...d} />
      ))}
      {items.fly.map((f, i) => (
        <Flyer key={`f${i}`} clk={clk} w={w} {...f} />
      ))}
      {items.sprouts.map((s, i) => (
        <Sprout key={`s${i}`} grow={grow} {...s} />
      ))}
    </Animated.View>
  );
}

export default memo(NatureFixFx);

const styles = StyleSheet.create({
  abs: { position: 'absolute', left: 0, top: 0 },
  clip: { overflow: 'hidden' },
  tint: { backgroundColor: 'rgba(180, 230, 190, 0.14)' },
  drop: { fontSize: 10, top: 0 },
  sprout: { position: 'absolute', bottom: 0 },
});

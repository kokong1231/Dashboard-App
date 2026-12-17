import React, { memo, useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  SharedValue,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { FONTS } from '@/theme';

/** 렌더 중엔 Math.random 대신 고정 시드 난수 (크기별로 같은 배치) */
function seeded(seed: number) {
  let v = (Math.floor(seed) * 9301 + 49297) % 233280;
  return () => {
    v = (v * 9301 + 49297) % 233280;
    return v / 233280;
  };
}

// ── 수습 연출 (ohs 해커) ─────────────────────────────────────────────────────
// 장난을 당한 섹션을 노트북으로 복구하는 동안: 초록 스캔 바가 훑고 지나가며
// 0/1 코드비가 쏟아지고, 구석의 터미널에 복구 명령이 깜빡인다.

const GREEN = '#39FF14';
const SCAN_MS = 1300;

function CodeColumn({
  x,
  h,
  phase,
  speed,
  clk,
  text,
}: {
  x: number;
  h: number;
  phase: number;
  speed: number;
  clk: SharedValue<number>;
  text: string;
}) {
  const st = useAnimatedStyle(() => {
    const f = (clk.value * speed + phase) % 1;
    return { transform: [{ translateY: f * (h + 90) - 90 }], opacity: 0.25 + 0.5 * (1 - f) };
  });
  return <Animated.Text style={[styles.col, { left: x }, st]}>{text}</Animated.Text>;
}

function HackerFixFx({ w, h }: { w: number; h: number; ms: number }) {
  const clk = useSharedValue(0);
  const on = useSharedValue(0);
  useEffect(() => {
    on.set(withTiming(1, { duration: 250 }));
    clk.set(withRepeat(withTiming(1, { duration: SCAN_MS, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(clk);
  }, [clk, on]);

  const cols = useMemo(() => {
    const rnd = seeded(w * 7);
    const n = Math.max(3, Math.min(12, Math.round(w / 34)));
    return Array.from({ length: n }, (_, i) => ({
      x: (i + 0.3 + rnd() * 0.4) * (w / n),
      phase: rnd(),
      speed: 0.6 + rnd() * 0.8,
      text: Array.from({ length: 6 }, () => (rnd() < 0.5 ? '0' : '1')).join('\n'),
    }));
  }, [w]);

  const root = useAnimatedStyle(() => ({ opacity: on.value }));
  const bar = useAnimatedStyle(() => ({ transform: [{ translateX: clk.value * (w + 60) - 50 }] }));
  const cursor = useAnimatedStyle(() => ({ opacity: clk.value % 0.5 < 0.25 ? 1 : 0 }));
  const small = w < 160;

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.clip, root]} pointerEvents="none">
      <View style={[StyleSheet.absoluteFill, styles.tint]} />
      {cols.map((c, i) => (
        <CodeColumn key={i} clk={clk} h={h} {...c} />
      ))}
      <Animated.View style={[styles.band, { height: h }, bar]}>
        <View style={styles.bandGlow} />
        <View style={styles.bandLine} />
      </Animated.View>
      {!small && (
        <View style={styles.term}>
          <Text style={styles.termText}>$ patch --revert prank</Text>
          <Animated.Text style={[styles.termText, cursor]}>▌</Animated.Text>
        </View>
      )}
    </Animated.View>
  );
}

export default memo(HackerFixFx);

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  tint: { backgroundColor: 'rgba(0, 40, 10, 0.18)' },
  col: {
    position: 'absolute',
    top: 0,
    fontFamily: FONTS.mono,
    fontSize: 10,
    lineHeight: 12,
    color: GREEN,
  },
  band: { position: 'absolute', top: 0, left: 0, width: 50, flexDirection: 'row' },
  bandGlow: { flex: 1, backgroundColor: 'rgba(57, 255, 20, 0.12)' },
  bandLine: {
    width: 2,
    backgroundColor: GREEN,
    shadowColor: GREEN,
    shadowOpacity: 1,
    shadowRadius: 8,
    elevation: 6,
  },
  term: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    flexDirection: 'row',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    borderWidth: 1,
    borderColor: 'rgba(57, 255, 20, 0.5)',
  },
  termText: { fontFamily: FONTS.mono, fontSize: 10, color: GREEN },
});

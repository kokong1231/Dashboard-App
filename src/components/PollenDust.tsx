import React, { memo, useEffect, useMemo, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { dustLevel, onClean, sectionRects } from '@/utils/sectionRects';
import { broomDir, broomSection, broomX } from '@/utils/broom';

/**
 * 몽글이가 한동안 들르지 않은 섹션에 꽃잎이 소복소복 쌓인다.
 * 꽃잎은 위에서 빙글빙글 살랑이며 천천히 내려와 바닥에 겹겹이 쌓이고,
 * 쌓일수록 공중에 흩날리는 꽃잎도 조금씩 늘어난다.
 * 몽글이가 와서 청소하면 빗자루가 지나가는 자리부터 쓸려 날아가고, 끝에 반짝인다.
 */

const PETALS = ['#FFB7C5', '#FFC0D8', '#FF99BB', '#F4A7D3', '#FFD1DC', '#FBE3EA'];
const COUNT = 48;
const AIRBORNE = 4;

function seeded(seed: number) {
  let s = (seed * 9301 + 49297) % 233280;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

interface GrainSpec {
  x: number; // 0..1
  restFromBottom: number; // px — 바닥에서 얼마나 위에 내려앉는지
  dropRatio: number; // 컨테이너 높이 대비 낙하 거리
  size: number; // 꽃잎 폭
  len: number; // 꽃잎 길이
  radii: [number, number, number, number]; // TL, TR, BR, BL — 비대칭이라 꽃잎 모양이 된다
  rest: number; // 내려앉은 뒤 각도
  spin: number; // 떨어지는 동안 도는 양 (deg)
  color: string;
  threshold: number;
  alpha: number;
  fallMs: number;
  sway: number;
  swayTurns: number;
}

/** 벚꽃잎 하나 — 폭보다 조금 길고 모서리 둥글기가 비대칭 */
function petalShape(r: () => number, base: number) {
  const size = base + r() * 3;
  const len = size * (1.3 + r() * 0.5);
  const big = () => size * (0.55 + r() * 0.35);
  const small = () => size * (0.1 + r() * 0.2);
  return { size, len, radii: [small(), big(), small(), big()] as GrainSpec['radii'] };
}

function makeGrains(seed: number): GrainSpec[] {
  const r = seeded(seed + 7);
  return Array.from({ length: COUNT }, () => {
    const landed = r() < 0.12; // 일부는 콘텐츠 위에 걸려 멈춘다
    return {
      x: 0.01 + r() * 0.97,
      // 바닥일수록 촘촘한 더미 모양
      restFromBottom: landed ? 30 + r() * 140 : 2 + Math.pow(r(), 2.4) * 16,
      dropRatio: 0.25 + r() * 0.55,
      ...petalShape(r, landed ? 4 : 5),
      rest: r() * 180 - 90,
      spin: (r() < 0.5 ? -1 : 1) * (240 + r() * 360),
      color: PETALS[Math.floor(r() * PETALS.length)],
      threshold: r() * 0.92,
      alpha: landed ? 0.3 + r() * 0.25 : 0.55 + r() * 0.4,
      fallMs: 6000 + r() * 6000,
      sway: 4 + r() * 10,
      swayTurns: 1 + Math.round(r() * 2),
    };
  });
}

/** 빗자루 끝이 이 거리 안으로 오면 꽃잎이 쓸려 날아간다 */
const BROOM_REACH = 20;

/**
 * 한 알갱이 — 활성화되면 위에서 흔들리며 내려와 자리를 잡는다.
 * 몽글이의 빗자루가 지나가면 쓸어 가는 방향으로 톡 튀어 오르며 날아간다.
 */
function Grain({
  g,
  active,
  w,
  h,
  seed,
  left,
}: {
  g: GrainSpec;
  active: boolean;
  w: number;
  h: number;
  seed: number;
  /** 섹션의 window x (청소 시작 때 갱신) */
  left: SharedValue<number>;
}) {
  const t = useSharedValue(0);
  const kick = useSharedValue(0);
  const kickDir = useSharedValue(1);
  useEffect(() => {
    cancelAnimation(kick);
    kick.set(0);
    if (active) t.set(withTiming(1, { duration: g.fallMs, easing: Easing.out(Easing.quad) }));
    else {
      cancelAnimation(t);
      t.set(0);
    }
  }, [active, g.fallMs, t, kick]);

  const gx = g.x * w + g.size / 2;
  useAnimatedReaction(
    () => broomSection.value === seed && Math.abs(broomX.value - left.value - gx) < BROOM_REACH,
    (hit, was) => {
      if (!hit || was || kick.get() > 0) return;
      kickDir.set(broomDir.get());
      kick.set(withTiming(1, { duration: 520 + (gx % 7) * 40, easing: Easing.out(Easing.quad) }));
    },
    [seed, gx],
  );

  const drop = h * g.dropRatio;
  const style = useAnimatedStyle(() => {
    const v = t.value;
    const air = 1 - v;
    const k = kick.value;
    // 쓸려 갈 땐 앞으로 밀리며 포물선으로 튀어 올랐다 사라진다
    const fly = k * (26 + (gx % 5) * 6) * kickDir.value;
    const hop = Math.sin(k * Math.PI) * (14 + (gx % 3) * 6) + k * 6;
    return {
      opacity: active ? Math.min(1, v * 5) * g.alpha * (1 - k) : 0,
      transform: [
        { translateY: -air * drop - hop },
        { translateX: Math.sin(v * Math.PI * 2 * g.swayTurns) * g.sway * air + fly },
        { rotate: `${g.rest + g.spin * air + k * 300 * kickDir.value}deg` },
        // 떨어질 땐 뒤집히듯 납작해졌다 펴진다
        { scaleX: 0.55 + 0.45 * Math.abs(Math.cos(air * Math.PI * g.swayTurns)) },
      ],
    };
  });

  return (
    <Animated.View
      style={[
        styles.grain,
        {
          left: g.x * w,
          top: h - g.restFromBottom - g.len,
          width: g.size,
          height: g.len,
          borderTopLeftRadius: g.radii[0],
          borderTopRightRadius: g.radii[1],
          borderBottomRightRadius: g.radii[2],
          borderBottomLeftRadius: g.radii[3],
          backgroundColor: g.color,
        },
        style,
      ]}
    />
  );
}

/** 공중에 흩날리는 꽃잎 — 쌓일수록 진해지고 빙글빙글 천천히 내려온다 */
function Floater({
  index,
  seed,
  level,
  w,
  h,
}: {
  index: number;
  seed: number;
  level: number;
  w: number;
  h: number;
}) {
  const spec = useMemo(() => {
    const r = seeded(seed * 31 + index * 7);
    return {
      x: r() * w,
      dur: 9000 + r() * 7000,
      delay: r() * 6000,
      sway: 6 + r() * 12,
      spin: (r() < 0.5 ? -1 : 1) * (360 + r() * 360),
      ...petalShape(r, 5),
    };
  }, [seed, index, w]);
  const t = useSharedValue(0);
  useEffect(() => {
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
    const edge = Math.min(1, v * 6, (1 - v) * 6);
    return {
      opacity: edge * level * 0.7,
      transform: [
        { translateY: v * (h - 10) },
        { translateX: Math.sin(v * Math.PI * 3) * spec.sway },
        { rotate: `${v * spec.spin}deg` },
        { scaleX: 0.55 + 0.45 * Math.abs(Math.cos(v * Math.PI * 4)) },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        styles.grain,
        {
          left: spec.x,
          top: 0,
          width: spec.size,
          height: spec.len,
          borderTopLeftRadius: spec.radii[0],
          borderTopRightRadius: spec.radii[1],
          borderBottomRightRadius: spec.radii[2],
          borderBottomLeftRadius: spec.radii[3],
          backgroundColor: PETALS[index % PETALS.length],
        },
        style,
      ]}
    />
  );
}

const SPARKS = [0.15, 0.35, 0.55, 0.75, 0.9];

function Spark({ left, run, delay }: { left: number; run: number; delay: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (run === 0) return;
    t.set(0);
    t.set(
      withDelay(
        delay,
        withSequence(withTiming(1, { duration: 380 }), withTiming(2, { duration: 520 })),
      ),
    );
  }, [run, delay, t]);
  const style = useAnimatedStyle(() => {
    const v = t.value;
    const o = v <= 1 ? v : 2 - v;
    return {
      opacity: run === 0 ? 0 : o,
      transform: [{ translateY: -v * 10 }, { scale: 0.6 + o * 0.6 }, { rotate: `${v * 60}deg` }],
    };
  });
  return <Animated.Text style={[styles.spark, { left: `${left * 100}%` }, style]}>✦</Animated.Text>;
}

function PollenDust({ seed }: { seed: number }) {
  const grains = useMemo(() => makeGrains(seed), [seed]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [level, setLevel] = useState(0);
  const [sparkRun, setSparkRun] = useState(0);
  const sweep = useSharedValue(1);
  const left = useSharedValue(0);

  // 쌓이는 정도는 천천히 갱신 — 알갱이가 몇 개씩 나눠서 내려앉는다
  useEffect(() => {
    const tick = () => setLevel(dustLevel(seed, Date.now()));
    const id = setInterval(tick, 10000);
    return () => clearInterval(id);
  }, [seed]);

  // 청소 시작 → 몽글이가 쓰는 동안 서서히 흩날려 걷히고, 끝에 반짝
  useEffect(
    () =>
      onClean((id, durMs) => {
        if (id !== seed) return;
        left.set(sectionRects.get(seed)?.x ?? 0);
        // 꽃잎은 빗자루가 지나가며 하나씩 쓸어 낸다 — 끝까지 남은 건 마지막에 살짝 걷힌다
        sweep.set(
          withDelay(
            durMs * 0.8,
            withTiming(0, { duration: durMs * 0.2, easing: Easing.inOut(Easing.quad) }),
          ),
        );
        setTimeout(() => {
          setLevel(0);
          setSparkRun(n => n + 1);
          // 알갱이가 모두 초기화된 다음 컨테이너를 다시 보이게
          sweep.set(withDelay(120, withTiming(1, { duration: 0 })));
        }, durMs);
      }),
    [seed, sweep, left],
  );

  const sweepStyle = useAnimatedStyle(() => ({
    opacity: sweep.value,
    transform: [{ translateY: (1 - sweep.value) * -6 }],
  }));

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize(prev => (prev.w === width && prev.h === height ? prev : { w: width, h: height }));
  };

  const { w, h } = size;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={onLayout}>
      {w > 0 && (
        <Animated.View style={[StyleSheet.absoluteFill, sweepStyle]}>
          {grains.map((g, i) => (
            <Grain key={i} g={g} active={level > g.threshold} w={w} h={h} seed={seed} left={left} />
          ))}
          {level > 0.05 &&
            Array.from({ length: AIRBORNE }, (_, i) => (
              <Floater key={i} index={i} seed={seed} level={level} w={w} h={h} />
            ))}
        </Animated.View>
      )}
      {SPARKS.map((l, i) => (
        <Spark key={i} left={l} run={sparkRun} delay={i * 90} />
      ))}
    </View>
  );
}

export default memo(PollenDust);

const styles = StyleSheet.create({
  grain: { position: 'absolute' },
  spark: { position: 'absolute', bottom: 14, fontSize: 11, color: '#FFE4EC' },
});

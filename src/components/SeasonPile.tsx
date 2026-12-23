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
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { dustLevel, onClean, sectionRects } from '@/utils/sectionRects';
import { broomDir, broomMode, broomSection, broomX } from '@/utils/broom';
import { FALL_COLORS, FallKind, petalShape, Radii, seeded } from '@/utils/season';

/**
 * 내리는 것이 섹션 바닥에 실시간으로 쌓인다.
 * 눈은 눈송이가 내려앉으며 눈 더미가 봉긋봉긋 솟고, 비는 물웅덩이가 번지고,
 * 꽃잎·낙엽은 한 장씩 내려와 겹겹이 쌓인다.
 * 몽글이가 와서 쓸면 빗자루가 지나가는 자리부터 날아가고(또는 눈덩이에 뭉쳐지고), 끝에 반짝인다.
 */

interface GrainSpec {
  x: number; // 0..1
  restFromBottom: number; // px — 바닥에서 얼마나 위에 자리 잡는지
  dropRatio: number; // 컨테이너 높이 대비 낙하 거리
  size: number; // 폭
  len: number; // 높이
  radii: Radii;
  rest: number; // 내려앉은 뒤 각도
  spin: number; // 떨어지는 동안 도는 양 (deg)
  color: string;
  threshold: number; // 이만큼 쌓였을 때 나타난다
  alpha: number;
  fallMs: number;
  sway: number;
  swayTurns: number;
  /** 떨어지는 대신 바닥에서 솟아오른다 (눈 더미·물웅덩이) */
  rise: boolean;
}

/** 일찍 나타나는 쪽으로 치우친 문턱값 — 쌓이기 시작하는 게 바로 보이게 */
const early = (r: () => number) => 0.02 + Math.pow(r(), 1.4) * 0.88;

function leafGrains(r: () => number, kind: FallKind): GrainSpec[] {
  const colors = FALL_COLORS[kind];
  const base = kind === 'petal' ? 5 : 7;
  return Array.from({ length: 64 }, () => {
    const landed = r() < 0.1; // 일부는 콘텐츠 위에 걸려 멈춘다
    return {
      x: 0.01 + r() * 0.97,
      // 바닥일수록 촘촘한 더미 모양
      restFromBottom: landed ? 30 + r() * 140 : 2 + Math.pow(r(), 2.2) * (base * 3.4),
      dropRatio: 0.25 + r() * 0.55,
      ...petalShape(r, landed ? base - 1 : base),
      rest: r() * 180 - 90,
      spin: (r() < 0.5 ? -1 : 1) * (240 + r() * 360),
      color: colors[Math.floor(r() * colors.length)],
      threshold: early(r),
      alpha: landed ? 0.35 + r() * 0.25 : 0.6 + r() * 0.4,
      fallMs: 4500 + r() * 4500,
      sway: 4 + r() * 10,
      swayTurns: 1 + Math.round(r() * 2),
      rise: false,
    };
  });
}

function snowGrains(r: () => number): GrainSpec[] {
  const colors = FALL_COLORS.snow;
  const flakes: GrainSpec[] = Array.from({ length: 44 }, () => {
    const landed = r() < 0.12;
    const s = 3 + r() * 4;
    return {
      x: 0.01 + r() * 0.97,
      restFromBottom: landed ? 30 + r() * 140 : 2 + Math.pow(r(), 2) * 22,
      dropRatio: 0.25 + r() * 0.55,
      size: s,
      len: s,
      radii: [s, s, s, s],
      rest: 0,
      spin: 0,
      color: colors[Math.floor(r() * colors.length)],
      threshold: early(r),
      alpha: landed ? 0.4 + r() * 0.3 : 0.75 + r() * 0.25,
      fallMs: 4000 + r() * 4000,
      sway: 5 + r() * 10,
      swayTurns: 1 + Math.round(r() * 2),
      rise: false,
    };
  });
  // 눈 더미 — 작은 둔덕이 먼저 솟고, 쌓일수록 더 큰 둔덕이 그 위로 올라온다
  const tiers: [number, number, number, number][] = [
    // [개수, 최소 높이, 문턱 시작, 문턱 폭]
    [9, 7, 0.04, 0.3],
    [8, 13, 0.3, 0.3],
    [7, 20, 0.58, 0.32],
  ];
  const mounds: GrainSpec[] = [];
  tiers.forEach(([n, minH, t0, tw]) => {
    for (let i = 0; i < n; i++) {
      const hgt = minH + r() * 6;
      const wid = hgt * (2.2 + r() * 1.2);
      mounds.push({
        x: (i + r() * 0.9) / n - 0.04,
        restFromBottom: -2,
        dropRatio: 0,
        size: wid,
        len: hgt,
        radii: [hgt, hgt, 0, 0],
        rest: 0,
        spin: 0,
        color: colors[Math.floor(r() * 2)],
        threshold: t0 + r() * tw,
        alpha: 0.96,
        fallMs: 5000,
        sway: 0,
        swayTurns: 0,
        rise: true,
      });
    }
  });
  return [...mounds, ...flakes];
}

function rainGrains(r: () => number): GrainSpec[] {
  // 물웅덩이 — 납작한 타원이 바닥에서 번져 나온다
  return Array.from({ length: 11 }, (_, i) => {
    const wid = 34 + r() * 52;
    const hgt = 5 + r() * 4;
    return {
      x: (i + r() * 0.8) / 11 - 0.03,
      restFromBottom: 1 + r() * 9,
      dropRatio: 0,
      size: wid,
      len: hgt,
      radii: [hgt, hgt, hgt, hgt],
      rest: 0,
      spin: 0,
      color: i % 3 === 0 ? '#9CCBFF' : '#6FAEF0',
      threshold: 0.03 + r() * 0.8,
      alpha: 0.5 + r() * 0.2,
      fallMs: 6000,
      sway: 0,
      swayTurns: 0,
      rise: true,
    };
  });
}

function makeGrains(seed: number, kind: FallKind): GrainSpec[] {
  const r = seeded(seed + 7);
  if (kind === 'snow') return snowGrains(r);
  if (kind === 'rain') return rainGrains(r);
  return leafGrains(r, kind);
}

/**
 * 한 알갱이 — 활성화되면 위에서 흔들리며 내려와(또는 바닥에서 솟아) 자리를 잡는다.
 * 몽글이의 빗자루가 지나가면 쓸어 가는 방향으로 톡 튀어 오르며 날아가고,
 * 눈덩이를 굴릴 땐 그 자리에서 눈덩이에 뭉쳐 들어간다.
 */
const Grain = memo(function Grain({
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
  const absorb = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(kick);
    kick.set(0);
    if (active) {
      t.set(
        withTiming(1, {
          duration: g.fallMs,
          easing: g.rise ? Easing.out(Easing.cubic) : Easing.out(Easing.quad),
        }),
      );
    } else {
      cancelAnimation(t);
      t.set(0);
    }
  }, [active, g.fallMs, g.rise, t, kick]);

  const gx = g.x * w + g.size / 2;
  // 넓은 둔덕·웅덩이는 가장자리에 닿아도 쓸린다
  const reach = Math.max(20, g.size * 0.45);
  useAnimatedReaction(
    () => broomSection.value === seed && Math.abs(broomX.value - left.value - gx) < reach,
    (hit, was) => {
      if (!hit || was || kick.get() > 0) return;
      kickDir.set(broomDir.get());
      absorb.set(broomMode.get());
      kick.set(withTiming(1, { duration: 520 + (gx % 7) * 40, easing: Easing.out(Easing.quad) }));
    },
    [seed, gx, reach],
  );

  const drop = h * g.dropRatio;
  const style = useAnimatedStyle(() => {
    const v = t.value;
    const air = 1 - v;
    const k = kick.value;
    const soak = absorb.value;
    // 쓸려 갈 땐 앞으로 밀리며 포물선으로 튀어 올랐다 사라지고, 뭉쳐질 땐 그 자리에서 빨려 든다
    const fly = k * (soak ? 12 : 26 + (gx % 5) * 6) * kickDir.value;
    const hop = soak ? k * 4 : Math.sin(k * Math.PI) * (14 + (gx % 3) * 6) + k * 6;
    const fade = active ? g.alpha * (1 - k) : 0;
    if (g.rise) {
      const grow = v * (soak ? 1 - k : 1);
      return {
        opacity: Math.min(1, v * 3) * fade,
        transform: [
          { translateX: fly },
          // 바닥을 붙인 채 위로 자란다
          { translateY: ((1 - grow) * g.len) / 2 - hop },
          { scaleY: Math.max(0.01, grow) },
          { scaleX: 0.6 + 0.4 * grow },
        ],
      };
    }
    return {
      opacity: Math.min(1, v * 5) * fade,
      transform: [
        { translateY: -air * drop - hop },
        { translateX: Math.sin(v * Math.PI * 2 * g.swayTurns) * g.sway * air + fly },
        { rotate: `${g.rest + g.spin * air + (soak ? 0 : k * 300 * kickDir.value)}deg` },
        // 떨어질 땐 뒤집히듯 납작해졌다 펴진다 (눈송이는 그대로)
        {
          scaleX:
            (g.spin ? 0.55 + 0.45 * Math.abs(Math.cos(air * Math.PI * g.swayTurns)) : 1) *
            (soak ? 1 - k * 0.8 : 1),
        },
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
});

const SPARKS = [0.15, 0.35, 0.55, 0.75, 0.9];
const SPARK_COLOR: Record<FallKind, string> = {
  snow: '#FFFFFF',
  rain: '#BFE1FF',
  petal: '#FFE4EC',
  leaf: '#FFE9B0',
  green: '#D9F7C4',
};

function Spark({
  left,
  run,
  delay,
  color,
}: {
  left: number;
  run: number;
  delay: number;
  color: string;
}) {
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
  return (
    <Animated.Text style={[styles.spark, { left: `${left * 100}%`, color }, style]}>
      ✦
    </Animated.Text>
  );
}

function SeasonPile({ seed, kind }: { seed: number; kind: FallKind }) {
  const grains = useMemo(() => makeGrains(seed, kind), [seed, kind]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [level, setLevel] = useState(() => dustLevel(seed));
  const [sparkRun, setSparkRun] = useState(0);
  const sweep = useSharedValue(1);
  const left = useSharedValue(0);

  // 쌓이는 정도를 2초마다 갱신 — 문턱을 넘은 알갱이만 다시 그려져 하나씩 내려앉는다
  useEffect(() => {
    const id = setInterval(() => setLevel(dustLevel(seed, Date.now())), 2000);
    return () => clearInterval(id);
  }, [seed]);

  // 청소 시작 → 몽글이가 쓰는 동안 서서히 걷히고, 끝에 반짝
  useEffect(
    () =>
      onClean((id, durMs) => {
        if (id !== seed) return;
        left.set(sectionRects.get(seed)?.x ?? 0);
        // 빗자루가 지나가며 하나씩 쓸어 낸다 — 끝까지 남은 건 마지막에 살짝 걷힌다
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
            <Grain
              key={`${kind}-${i}`}
              g={g}
              active={level > g.threshold}
              w={w}
              h={h}
              seed={seed}
              left={left}
            />
          ))}
        </Animated.View>
      )}
      {SPARKS.map((l, i) => (
        <Spark key={i} left={l} run={sparkRun} delay={i * 90} color={SPARK_COLOR[kind]} />
      ))}
    </View>
  );
}

export default memo(SeasonPile);

const styles = StyleSheet.create({
  grain: { position: 'absolute' },
  spark: { position: 'absolute', bottom: 14, fontSize: 11 },
});

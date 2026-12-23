import React, { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeOut,
  SharedValue,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

// ── 몽글이의 계절 소품 ───────────────────────────────────────────────────────
// 비 오는 날의 우산·물보라, 낙엽 속 책·모닥불·군고구마, 눈덩이·눈사람·눈토끼.

/** 도트 그림 — 같은 색이 이어지는 픽셀은 하나의 View 로 합친다 */
export const Pixels = memo(function Pixels({
  rows,
  palette,
  px,
}: {
  rows: string[];
  palette: Record<string, string>;
  px: number;
}) {
  return (
    <>
      {rows.map((row, y) => {
        const runs: React.ReactNode[] = [];
        let i = 0;
        while (i < row.length) {
          const ch = row[i];
          let j = i;
          while (j < row.length && row[j] === ch) j++;
          if (ch !== '.') {
            runs.push(
              <View
                key={`${y}-${i}`}
                style={{
                  position: 'absolute',
                  left: i * px,
                  top: y * px,
                  width: (j - i) * px,
                  height: px,
                  backgroundColor: palette[ch],
                }}
              />,
            );
          }
          i = j;
        }
        return runs;
      })}
    </>
  );
});

// ── 우산 ─────────────────────────────────────────────────────────────────────

const UMBRELLA_ROWS = [
  '.....rrrrrr.....',
  '...rrRrrrrRrr...',
  '.rrrrRrrrrRrrrr.',
  'rrrrrRrrrrRrrrrr',
  'r..r...hh...r..r',
  '.......hh.......',
];
const UMBRELLA_PALETTE = { r: '#FF6B8A', R: '#FFC2D1', h: '#7A5230' };
export const UMBRELLA_RISE = 15;

/** 머리 위로 쓰는 우산 (스프라이트와 같은 3dp 픽셀, 폭 16칸) */
export const Umbrella = memo(function Umbrella() {
  return (
    <Animated.View
      entering={FadeIn.duration(250)}
      exiting={FadeOut.duration(250)}
      style={styles.umbrella}
      pointerEvents="none"
    >
      <Pixels rows={UMBRELLA_ROWS} palette={UMBRELLA_PALETTE} px={3} />
    </Animated.View>
  );
});

// ── 책 ───────────────────────────────────────────────────────────────────────

const BOOK_ROWS = ['cccc.cccc', 'cwwwcwwwc', 'cwlwcwlwc', 'cwwwcwwwc', '.ccccccc.'];
const BOOK_PALETTE = { c: '#7B2FBE', w: '#FFFFFF', l: '#B8BDD6' };

/** 두 손에 펼쳐 든 책 — 가끔 책장이 넘어간다 */
export function Book() {
  const page = useSharedValue(0);
  useEffect(() => {
    page.set(withRepeat(withTiming(1, { duration: 2200, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(page);
  }, [page]);
  const pageStyle = useAnimatedStyle(() => {
    // 주기의 마지막 20% 동안만 오른쪽 책장이 왼쪽으로 넘어간다
    const f = Math.max(0, (page.value - 0.8) / 0.2);
    return {
      opacity: f > 0 ? 1 : 0,
      transform: [{ translateX: -f * 6 }, { scaleX: Math.max(0.1, Math.abs(1 - f * 2)) }],
    };
  });
  return (
    <Animated.View
      entering={ZoomIn.duration(220)}
      exiting={FadeOut.duration(200)}
      style={styles.book}
      pointerEvents="none"
    >
      <Pixels rows={BOOK_ROWS} palette={BOOK_PALETTE} px={2} />
      <Animated.View style={[styles.bookPage, pageStyle]} />
    </Animated.View>
  );
}

// ── 모닥불 · 군고구마 ────────────────────────────────────────────────────────

function Flame({
  color,
  left,
  w,
  h,
  flow,
  phase,
}: {
  color: string;
  left: number;
  w: number;
  h: number;
  flow: SharedValue<number>;
  phase: number;
}) {
  const style = useAnimatedStyle(() => {
    const f = Math.sin((flow.value + phase) * Math.PI * 2);
    const grow = 0.8 + 0.25 * f;
    return {
      transform: [{ translateX: f * 1.2 }, { translateY: ((1 - grow) * h) / 2 }, { scaleY: grow }],
    };
  });
  return (
    <Animated.View
      style={[
        styles.flame,
        {
          left,
          width: w,
          height: h,
          backgroundColor: color,
          borderTopLeftRadius: w,
          borderTopRightRadius: w,
          borderBottomLeftRadius: w / 3,
          borderBottomRightRadius: w / 3,
        },
        style,
      ]}
    />
  );
}

function Smoke({ flow, phase, left }: { flow: SharedValue<number>; phase: number; left: number }) {
  const style = useAnimatedStyle(() => {
    const ph = (flow.value + phase) % 1;
    return {
      opacity: (1 - ph) * 0.45,
      transform: [
        { translateY: -ph * 22 },
        { translateX: Math.sin(ph * 5) * 3 },
        { scale: 0.6 + ph },
      ],
    };
  });
  return <Animated.View style={[styles.smoke, { left }, style]} />;
}

/** 긁어모은 낙엽 더미에 피운 모닥불 (다 익으면 small 로 사그라든다) */
export function Campfire({ flow, small }: { flow: SharedValue<number>; small: boolean }) {
  return (
    <Animated.View
      entering={ZoomIn.duration(350)}
      exiting={FadeOut.duration(500)}
      style={styles.fire}
      pointerEvents="none"
    >
      <View style={[styles.fireFlames, small && styles.fireSmall]}>
        <Smoke flow={flow} phase={0} left={12} />
        <Smoke flow={flow} phase={0.5} left={17} />
        <Flame color="#E8452C" left={6} w={12} h={18} flow={flow} phase={0.3} />
        <Flame color="#FF9D2E" left={12} w={12} h={22} flow={flow} phase={0} />
        <Flame color="#FFE27A" left={13} w={7} h={12} flow={flow} phase={0.6} />
      </View>
      {/* 낙엽 더미 */}
      <View style={[styles.heapLeaf, styles.heapA]} />
      <View style={[styles.heapLeaf, styles.heapB]} />
      <View style={[styles.heapLeaf, styles.heapC]} />
      <View style={[styles.heapLeaf, styles.heapD]} />
    </Animated.View>
  );
}

/** 호호 불어 먹는 군고구마 */
export function SweetPotato() {
  const nib = useSharedValue(0);
  useEffect(() => {
    nib.set(
      withRepeat(withTiming(1, { duration: 420, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
    return () => cancelAnimation(nib);
  }, [nib]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: -nib.value * 3 }, { rotate: `${-12 + nib.value * 8}deg` }],
  }));
  return (
    <Animated.View
      entering={ZoomIn.duration(250)}
      exiting={FadeOut.duration(200)}
      style={[styles.potato, style]}
      pointerEvents="none"
    >
      <View style={styles.potatoSkin} />
      <View style={styles.potatoFlesh} />
    </Animated.View>
  );
}

// ── 눈덩이 ───────────────────────────────────────────────────────────────────

export const BALL_D = 28;

/** 몸 앞에서 굴리는 눈덩이 — size(0..1) 만큼 커지고, 굴러가는 방향으로 돈다 */
export function SnowBall({
  face,
  flow,
  size,
  boxW,
  boxH,
}: {
  face: SharedValue<number>;
  flow: SharedValue<number>;
  size: SharedValue<number>;
  boxW: number;
  boxH: number;
}) {
  const flipStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: face.value }] }));
  const ballStyle = useAnimatedStyle(() => ({
    transform: [
      // 바닥에 붙인 채 커진다
      { translateY: ((1 - size.value) * BALL_D) / 2 },
      { scale: size.value },
      { rotate: `${flow.value * 360}deg` },
    ],
  }));
  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      exiting={FadeOut.duration(150)}
      style={[styles.abs, { width: boxW, height: boxH }, flipStyle]}
      pointerEvents="none"
    >
      <Animated.View
        style={[styles.ball, { left: boxW + 8 - BALL_D / 2, top: boxH + 6 - BALL_D }, ballStyle]}
      >
        <View style={styles.ballShadeA} />
        <View style={styles.ballShadeB} />
      </Animated.View>
    </Animated.View>
  );
}

// ── 눈 조각 (눈사람 · 눈토끼) ────────────────────────────────────────────────

export interface SculptSpec {
  key: number;
  section: number;
  type: 'snowman' | 'bunny';
  /** 오버레이 좌표 — 조각의 가운데 x, 바닥 y */
  x: number;
  y: number;
  /** 1 몸통, 2 머리, 3 꾸미기 완성 */
  stage: number;
}

const SCULPT_W = 60;
const SCULPT_H = 70;
const pop = ZoomIn.duration(320);

function Snowman({ stage }: { stage: number }) {
  return (
    <>
      <Animated.View entering={pop} style={styles.smBody} />
      {stage >= 2 && <Animated.View entering={pop} style={styles.smHead} />}
      {stage >= 3 && (
        <>
          <Animated.View entering={pop} style={[styles.smArm, styles.smArmL]} />
          <Animated.View entering={pop} style={[styles.smArm, styles.smArmR]} />
          <Animated.View entering={pop} style={styles.smScarf} />
          <Animated.View entering={pop} style={styles.smScarfTail} />
          <Animated.View entering={pop} style={[styles.smDot, styles.smEyeL]} />
          <Animated.View entering={pop} style={[styles.smDot, styles.smEyeR]} />
          <Animated.View entering={pop} style={styles.smNose} />
          <Animated.View entering={pop} style={[styles.smDot, styles.smBtnA]} />
          <Animated.View entering={pop} style={[styles.smDot, styles.smBtnB]} />
          <Animated.View entering={pop} style={styles.smHatBrim} />
          <Animated.View entering={pop} style={styles.smHat} />
        </>
      )}
    </>
  );
}

function Bunny({ stage }: { stage: number }) {
  return (
    <>
      <Animated.View entering={pop} style={styles.bnBody} />
      {stage >= 2 && <Animated.View entering={pop} style={styles.bnHead} />}
      {stage >= 3 && (
        <>
          <Animated.View entering={pop} style={[styles.bnEar, styles.bnEarA]} />
          <Animated.View entering={pop} style={[styles.bnEar, styles.bnEarB]} />
          <Animated.View entering={pop} style={styles.bnEye} />
          <Animated.View entering={pop} style={styles.bnTail} />
        </>
      )}
    </>
  );
}

/** 몽글이가 쌓인 눈으로 빚어 섹션에 세워 두는 눈 조각 */
export const Sculpt = memo(function Sculpt({ spec }: { spec: SculptSpec }) {
  return (
    <Animated.View
      exiting={FadeOut.duration(900)}
      style={[styles.sculpt, { left: spec.x - SCULPT_W / 2, top: spec.y - SCULPT_H }]}
      pointerEvents="none"
    >
      {spec.type === 'snowman' ? <Snowman stage={spec.stage} /> : <Bunny stage={spec.stage} />}
    </Animated.View>
  );
});

// ── 물보라 · 눈 던지기 (마운트될 때 한 번 재생) ───────────────────────────────

function Droplet({ t, index, n }: { t: SharedValue<number>; index: number; n: number }) {
  const side = index % 2 ? 1 : -1;
  const reach = 12 + (index >> 1) * 9;
  const peak = 12 + ((index * 7) % 3) * 6;
  const style = useAnimatedStyle(() => {
    const v = t.value;
    return {
      opacity: v <= 0 ? 0 : 1 - v,
      transform: [
        { translateX: side * reach * v },
        { translateY: -Math.sin(v * Math.PI) * peak + v * 4 },
        { scale: 1 - v * 0.4 },
      ],
    };
  });
  return <Animated.View style={[styles.droplet, index >= n - 2 && styles.dropletBig, style]} />;
}

/** 물웅덩이에 내려앉을 때 양옆으로 튀는 물보라 */
export function Splash() {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withTiming(1, { duration: 480, easing: Easing.out(Easing.quad) }));
  }, [t]);
  return (
    <View style={styles.splash} pointerEvents="none">
      {Array.from({ length: 8 }, (_, i) => (
        <Droplet key={i} t={t} index={i} n={8} />
      ))}
    </View>
  );
}

function Shard({ t, index }: { t: SharedValue<number>; index: number }) {
  const ang = (index / 5) * Math.PI * 2 + 0.4;
  const style = useAnimatedStyle(() => {
    const b = Math.max(0, (t.value - 0.7) / 0.3);
    return {
      opacity: b > 0 ? 1 - b : 0,
      transform: [
        { translateX: Math.cos(ang) * b * 14 },
        { translateY: Math.sin(ang) * b * 12 - b * 4 },
      ],
    };
  });
  return <Animated.View style={[styles.shard, style]} />;
}

/** 눈덩이를 포물선으로 던져 저만치서 퍽! 하고 부서진다 */
export function SnowThrow({ dir }: { dir: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withTiming(1, { duration: 900, easing: Easing.linear }));
  }, [t]);
  const moveStyle = useAnimatedStyle(() => {
    const f = Math.min(1, t.value / 0.7);
    return {
      transform: [
        { translateX: dir * f * 84 },
        { translateY: -Math.sin(f * Math.PI) * 44 + f * 22 },
      ],
    };
  });
  const ballStyle = useAnimatedStyle(() => ({ opacity: t.value > 0 && t.value < 0.7 ? 1 : 0 }));
  return (
    <Animated.View style={[styles.throw, moveStyle]} pointerEvents="none">
      <Animated.View style={[styles.throwBall, ballStyle]} />
      {[0, 1, 2, 3, 4].map(i => (
        <Shard key={i} t={t} index={i} />
      ))}
    </Animated.View>
  );
}

const SNOW = '#F6FBFF';
const SNOW_SHADE = '#DCE9F7';
const INK = '#2A1840';

const styles = StyleSheet.create({
  abs: { position: 'absolute', left: 0, top: 0 },
  umbrella: { position: 'absolute', left: 0, top: -UMBRELLA_RISE, width: 48, height: 18 },

  book: { position: 'absolute', left: 15, top: 33, width: 18, height: 10 },
  bookPage: {
    position: 'absolute',
    left: 10,
    top: 2,
    width: 6,
    height: 6,
    backgroundColor: '#E8E3F5',
  },

  fire: { position: 'absolute', left: 52, top: 22, width: 34, height: 36 },
  fireFlames: { position: 'absolute', left: 0, top: 0, width: 34, height: 28 },
  fireSmall: { transform: [{ translateY: 7 }, { scale: 0.5 }], opacity: 0.8 },
  flame: { position: 'absolute', bottom: 0 },
  smoke: {
    position: 'absolute',
    top: 2,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#B8BDD6',
  },
  heapLeaf: { position: 'absolute', height: 7, borderTopLeftRadius: 7, borderBottomRightRadius: 7 },
  heapA: { left: 0, top: 27, width: 14, backgroundColor: '#B5651D' },
  heapB: { left: 10, top: 25, width: 15, backgroundColor: '#E0822B' },
  heapC: { left: 20, top: 28, width: 14, backgroundColor: '#C8452C' },
  heapD: { left: 6, top: 30, width: 20, backgroundColor: '#E8B23C' },

  potato: { position: 'absolute', left: 16, top: 30, width: 17, height: 8 },
  potatoSkin: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 17,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#8A3B6B',
  },
  potatoFlesh: {
    position: 'absolute',
    left: 10,
    top: 1,
    width: 7,
    height: 6,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: '#FFD45E',
  },

  ball: {
    position: 'absolute',
    width: BALL_D,
    height: BALL_D,
    borderRadius: BALL_D / 2,
    backgroundColor: SNOW,
  },
  ballShadeA: {
    position: 'absolute',
    left: 6,
    top: 16,
    width: 8,
    height: 5,
    borderRadius: 3,
    backgroundColor: SNOW_SHADE,
  },
  ballShadeB: {
    position: 'absolute',
    left: 17,
    top: 7,
    width: 5,
    height: 4,
    borderRadius: 2,
    backgroundColor: SNOW_SHADE,
  },

  sculpt: { position: 'absolute', width: SCULPT_W, height: SCULPT_H },
  // 눈사람 — 가운데 x = 30
  smBody: {
    position: 'absolute',
    left: 13,
    top: 36,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: SNOW,
  },
  smHead: {
    position: 'absolute',
    left: 19,
    top: 18,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: SNOW,
  },
  smDot: { position: 'absolute', width: 3, height: 3, borderRadius: 1.5, backgroundColor: INK },
  smEyeL: { left: 25, top: 25 },
  smEyeR: { left: 33, top: 25 },
  smNose: {
    position: 'absolute',
    left: 30,
    top: 29,
    width: 9,
    height: 3,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: '#FF8A3D',
  },
  smBtnA: { left: 28.5, top: 46 },
  smBtnB: { left: 28.5, top: 54 },
  smArm: { position: 'absolute', top: 44, width: 14, height: 2, backgroundColor: '#8B5A2B' },
  smArmL: { left: 2, transform: [{ rotate: '28deg' }] },
  smArmR: { left: 44, transform: [{ rotate: '-28deg' }] },
  smScarf: {
    position: 'absolute',
    left: 18,
    top: 36,
    width: 24,
    height: 5,
    borderRadius: 2,
    backgroundColor: '#E8452C',
  },
  smScarfTail: {
    position: 'absolute',
    left: 36,
    top: 39,
    width: 5,
    height: 10,
    borderRadius: 2,
    backgroundColor: '#E8452C',
  },
  smHatBrim: {
    position: 'absolute',
    left: 19,
    top: 17,
    width: 22,
    height: 3,
    backgroundColor: INK,
  },
  smHat: {
    position: 'absolute',
    left: 23,
    top: 7,
    width: 14,
    height: 11,
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
    backgroundColor: INK,
  },
  // 눈토끼 — 오른쪽을 바라보고 엎드린 모양
  bnBody: {
    position: 'absolute',
    left: 8,
    top: 46,
    width: 40,
    height: 24,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 16,
    backgroundColor: SNOW,
  },
  bnHead: {
    position: 'absolute',
    left: 34,
    top: 40,
    width: 22,
    height: 20,
    borderRadius: 10,
    backgroundColor: SNOW,
  },
  bnEar: {
    position: 'absolute',
    top: 28,
    width: 6,
    height: 15,
    borderRadius: 3,
    backgroundColor: '#58B368',
  },
  bnEarA: { left: 37, transform: [{ rotate: '-20deg' }] },
  bnEarB: { left: 44, transform: [{ rotate: '-6deg' }] },
  bnEye: {
    position: 'absolute',
    left: 48,
    top: 47,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E8452C',
  },
  bnTail: {
    position: 'absolute',
    left: 3,
    top: 54,
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: SNOW_SHADE,
  },

  splash: { position: 'absolute', left: 24, top: 58, width: 1, height: 1 },
  droplet: {
    position: 'absolute',
    left: -1.5,
    top: -1.5,
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: '#9CCBFF',
  },
  dropletBig: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: '#CFE6FF' },

  throw: { position: 'absolute', left: 24, top: 20, width: 1, height: 1 },
  throwBall: {
    position: 'absolute',
    left: -5,
    top: -5,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: SNOW,
  },
  shard: {
    position: 'absolute',
    left: -2,
    top: -2,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: SNOW,
  },
});

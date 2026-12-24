import React, { memo, useEffect, useMemo, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  SharedValue,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { FONTS } from '@/theme';
import { PrankEffect, PrankPlan, TRANSFORM_KINDS } from '@/prank/prankTypes';
import { SceneOverlay, useSceneTransform } from './PrankScene';
import FixFx from './PrankFixFx';
import { usePrankStore } from '@/store/usePrankStore';

// ── 장난 효과 ────────────────────────────────────────────────────────────────
// amt(0→1) 하나로 효과의 진행 정도를 그린다: 장난칠 때 0→1, 수습하면 1→0.
// 실제 섹션(PrankSection)과 보고 카드의 미니맵(데모)이 같은 그림을 쓴다.

const FONT = FONTS.sans;

function seeded(seed: number) {
  let s = (seed * 9301 + 49297) % 233280;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

/** 섹션 내용물을 움직이는 효과 (뒤집기·기울이기·떨기·찌그러뜨리기·거울) */
export function usePrankTransform(effects: PrankEffect[] | null, amt: SharedValue<number>) {
  const kind = effects?.find(e => TRANSFORM_KINDS.includes(e.kind))?.kind ?? null;
  const clk = useSharedValue(0);
  useEffect(() => {
    if (kind !== 'shake') return;
    clk.set(withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(clk);
  }, [kind, clk]);
  return useAnimatedStyle(() => {
    const a = amt.value;
    switch (kind) {
      case 'flip':
        return { transform: [{ rotate: `${180 * a}deg` }] };
      case 'tilt':
        return { transform: [{ translateY: 6 * a }, { rotate: `${-9 * a}deg` }] };
      case 'shake': {
        const t = clk.value * Math.PI * 2;
        return {
          transform: [
            { translateX: Math.sin(t * 9) * 4 * a },
            { translateY: Math.cos(t * 7) * 2 * a },
            { rotate: `${Math.sin(t * 5) * 1.6 * a}deg` },
          ],
        };
      }
      case 'squish':
        return { transform: [{ scaleX: 1 + 0.06 * a }, { scaleY: 1 - 0.45 * a }] };
      case 'mirror':
        return { transform: [{ scaleX: 1 - 2 * a }] };
      default:
        return { transform: [] };
    }
  });
}

// ── 덧씌우는 효과들 ──────────────────────────────────────────────────────────

function Graffiti({
  e,
  amt,
  w,
  h,
}: {
  e: PrankEffect;
  amt: SharedValue<number>;
  w: number;
  h: number;
}) {
  const size = Math.max(9, Math.min(w / Math.max(3, e.text.length * 0.9), h * 0.32, 54));
  const style = useAnimatedStyle(() => {
    const a = amt.value;
    return {
      opacity: Math.min(1, a * 1.6),
      transform: [{ rotate: '-12deg' }, { scale: 1.5 - 0.5 * Math.min(1, a * 1.3) }],
    };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.center, style]} pointerEvents="none">
      <Text
        numberOfLines={1}
        style={[
          styles.graffiti,
          { fontSize: size, color: e.color, textShadowColor: e.color, maxWidth: w * 0.95 },
        ]}
      >
        {e.text}
      </Text>
    </Animated.View>
  );
}

function Sticker({
  ch,
  i,
  n,
  x,
  y,
  size,
  rot,
  amt,
}: {
  ch: string;
  i: number;
  n: number;
  x: number;
  y: number;
  size: number;
  rot: number;
  amt: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    // 하나씩 차례로 톡톡 붙고, 수습할 땐 차례로 떨어진다
    const k = Math.max(0, Math.min(1, (amt.value - (i / n) * 0.7) * 4));
    return { opacity: k, transform: [{ scale: 0.3 + k * 0.7 }, { rotate: `${rot}deg` }] };
  });
  return (
    <Animated.Text style={[styles.sticker, { left: x, top: y, fontSize: size }, style]}>
      {ch}
    </Animated.Text>
  );
}

function Stickers({
  e,
  amt,
  w,
  h,
  seed,
}: {
  e: PrankEffect;
  amt: SharedValue<number>;
  w: number;
  h: number;
  seed: number;
}) {
  const chars = Array.from(e.emoji.replace(/\u200D|\uFE0F/g, '')).filter(c => c.trim());
  const items = useMemo(() => {
    const r = seeded(seed + 3);
    const n = 14;
    const size = Math.max(10, Math.min(w, h) * 0.14);
    return Array.from({ length: n }, (_, i) => ({
      ch: chars[i % Math.max(1, chars.length)] ?? '✨',
      x: r() * (w - size),
      y: r() * (h - size),
      rot: r() * 50 - 25,
      size: size * (0.8 + r() * 0.5),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [e.emoji, w, h, seed]);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {items.map((it, i) => (
        <Sticker key={i} i={i} n={items.length} amt={amt} {...it} />
      ))}
    </View>
  );
}

function FloodItem({
  ch,
  x,
  y,
  size,
  h,
  amt,
}: {
  ch: string;
  x: number;
  y: number;
  size: number;
  h: number;
  amt: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    // 바닥부터 차오르는 높이 안에 들어오면 보인다
    const level = amt.value * h * 0.5;
    const k = Math.max(0, Math.min(1, (level - (h - y - size)) / size));
    return { opacity: k, transform: [{ translateY: (1 - k) * size }] };
  });
  return (
    <Animated.Text style={[styles.sticker, { left: x, top: y, fontSize: size }, style]}>
      {ch}
    </Animated.Text>
  );
}

function Flood({
  e,
  amt,
  w,
  h,
  seed,
}: {
  e: PrankEffect;
  amt: SharedValue<number>;
  w: number;
  h: number;
  seed: number;
}) {
  const chars = Array.from(e.emoji.replace(/\u200D|\uFE0F/g, '')).filter(c => c.trim());
  const items = useMemo(() => {
    const r = seeded(seed + 11);
    const size = Math.max(9, Math.min(w, h) * 0.1);
    const out: { ch: string; x: number; y: number; size: number }[] = [];
    const cols = Math.max(3, Math.floor(w / (size * 0.85)));
    const rows = Math.max(2, Math.floor((h * 0.5) / (size * 0.8)));
    for (let row = 0; row < rows; row++) {
      for (let c = 0; c < cols; c++) {
        out.push({
          ch: chars[(row * cols + c) % Math.max(1, chars.length)] ?? '✨',
          x: c * size * 0.85 + (row % 2) * size * 0.4 + (r() - 0.5) * 4,
          y: h - size * 1.1 - row * size * 0.78 + (r() - 0.5) * 4,
          size,
        });
      }
    }
    return out.slice(0, 90);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [e.emoji, w, h, seed]);
  return (
    <View style={[StyleSheet.absoluteFill, styles.clip]} pointerEvents="none">
      {items.map((it, i) => (
        <FloodItem key={i} h={h} amt={amt} {...it} />
      ))}
    </View>
  );
}

function Tint({ e, amt }: { e: PrankEffect; amt: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({ opacity: amt.value * 0.38 }));
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { backgroundColor: e.color }, style]}
      pointerEvents="none"
    />
  );
}

function Fog({ e, amt, w, h }: { e: PrankEffect; amt: SharedValue<number>; w: number; h: number }) {
  const fog = useAnimatedStyle(() => ({ opacity: amt.value * 0.82 }));
  const writing = useAnimatedStyle(() => ({
    opacity: Math.max(0, (amt.value - 0.55) / 0.45),
  }));
  const size = Math.max(9, Math.min(w / Math.max(3, e.text.length), h * 0.25, 40));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.center, fog]} pointerEvents="none">
      <View style={[StyleSheet.absoluteFill, styles.fog]} />
      <View
        style={[styles.fogBlob, { left: -w * 0.1, top: h * 0.1, width: w * 0.7, height: h * 0.5 }]}
      />
      <View
        style={[styles.fogBlob, { left: w * 0.4, top: h * 0.45, width: w * 0.7, height: h * 0.6 }]}
      />
      <Animated.Text
        numberOfLines={1}
        style={[styles.fogText, { fontSize: size, maxWidth: w * 0.9 }, writing]}
      >
        {e.text}
      </Animated.Text>
    </Animated.View>
  );
}

function Banner({ e, amt, w }: { e: PrankEffect; amt: SharedValue<number>; w: number }) {
  const small = w < 160;
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, amt.value * 2),
    transform: [{ translateY: (Math.min(1, amt.value * 1.4) - 1) * 40 }],
  }));
  return (
    <Animated.View
      style={[styles.banner, small && styles.bannerSmall, { backgroundColor: e.color }, style]}
      pointerEvents="none"
    >
      <Text numberOfLines={1} style={[styles.bannerText, small && styles.bannerTextSmall]}>
        {`📣 ${e.text}`}
      </Text>
    </Animated.View>
  );
}

/** 섹션 위에 덧씌우는 효과들 (변형 효과는 usePrankTransform 이 맡는다) */
export const PrankOverlay = memo(function PrankOverlay({
  effects,
  amt,
  w,
  h,
  seed,
}: {
  effects: PrankEffect[];
  amt: SharedValue<number>;
  w: number;
  h: number;
  seed: number;
}) {
  if (w <= 0 || h <= 0) return null;
  return (
    <>
      {effects.map((e, i) => {
        switch (e.kind) {
          case 'graffiti':
            return <Graffiti key={i} e={e} amt={amt} w={w} h={h} />;
          case 'stickers':
            return <Stickers key={i} e={e} amt={amt} w={w} h={h} seed={seed} />;
          case 'flood':
            return <Flood key={i} e={e} amt={amt} w={w} h={h} seed={seed} />;
          case 'tint':
            return <Tint key={i} e={e} amt={amt} />;
          case 'fog':
            return <Fog key={i} e={e} amt={amt} w={w} h={h} />;
          case 'banner':
            return <Banner key={i} e={e} amt={amt} w={w} />;
          default:
            return null;
        }
      })}
    </>
  );
});

// ── 장난 한 편 = 정해진 효과(예비 장난) + Claude 가 그린 장면 ───────────────

/** 섹션 내용물 비틀기 — 장면이 있으면 장면의 transform, 없으면 정해진 효과 */
export function usePlanTransform(
  plan: PrankPlan | null,
  amt: SharedValue<number>,
  w: number,
  h: number,
) {
  const scene = plan?.scene ?? null;
  const fx = usePrankTransform(scene ? null : plan?.effects ?? null, amt);
  const sc = useSceneTransform(scene, amt, w, h);
  return scene ? sc : fx;
}

export function PlanOverlay({
  plan,
  amt,
  w,
  h,
  seed,
}: {
  plan: PrankPlan;
  amt: SharedValue<number>;
  w: number;
  h: number;
  seed: number;
}) {
  return (
    <>
      {plan.effects.length > 0 && (
        <PrankOverlay effects={plan.effects} amt={amt} w={w} h={h} seed={seed} />
      )}
      {plan.scene && <SceneOverlay scene={plan.scene} amt={amt} w={w} h={h} seed={seed} />}
    </>
  );
}

// ── 실제 섹션에 거는 래퍼 ────────────────────────────────────────────────────

/**
 * 상대 펫이 이 섹션에 장난을 치면 내용물이 뒤집히거나 낙서가 덮이고,
 * 내 펫이 수습하는 동안 조금씩(엎치락뒤치락) 원래대로 돌아온다.
 */
function PrankSection({
  seed,
  off = false,
  children,
}: {
  seed: number;
  /** 연출을 감춘다 (내용물 트리는 그대로) */
  off?: boolean;
  children: React.ReactNode;
}) {
  const plan = usePrankStore(s => (!off && s.inc.plan?.section === seed ? s.inc.plan : null));
  const phase = usePrankStore(s => s.inc.phase);
  const fixMs = usePrankStore(s => s.inc.fixMs);
  const amt = useSharedValue(0);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const transform = usePlanTransform(plan, amt, size.w, size.h);

  const active = !!plan && phase !== 'idle' && phase !== 'arrive';
  useEffect(() => {
    if (!plan) {
      cancelAnimation(amt);
      amt.set(0);
      return;
    }
    if (phase === 'pranking') {
      // 그린 장면은 요소가 차례로 펼쳐지도록 천천히
      amt.set(
        plan.scene
          ? withTiming(1, { duration: 3600, easing: Easing.inOut(Easing.quad) })
          : withTiming(1, { duration: 1600, easing: Easing.out(Easing.back(1.4)) }),
      );
    } else if (phase === 'leave' || phase === 'pranked') {
      amt.set(withTiming(1, { duration: 200 }));
    } else if (phase === 'fixing') {
      // 한 번에 안 돌아온다 — 고쳤다가 살짝 되돌아갔다가 다시
      const d = fixMs;
      amt.set(
        withSequence(
          withTiming(0.55, { duration: d * 0.3, easing: Easing.inOut(Easing.quad) }),
          withTiming(0.7, { duration: d * 0.1 }),
          withTiming(0.25, { duration: d * 0.3, easing: Easing.inOut(Easing.quad) }),
          withTiming(0.32, { duration: d * 0.08 }),
          withTiming(0, { duration: d * 0.22, easing: Easing.out(Easing.quad) }),
        ),
      );
    }
  }, [plan, phase, fixMs, amt]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize(p => (p.w === width && p.h === height ? p : { w: width, h: height }));
  };

  return (
    <View style={styles.fill} onLayout={onLayout}>
      <Animated.View style={[styles.fill, transform]}>{children}</Animated.View>
      {active && plan && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <PlanOverlay plan={plan} amt={amt} w={size.w} h={size.h} seed={seed} />
        </View>
      )}
      {/* 내 펫이 수습하는 동안 — 각자의 방식(해커: 코드 복구 / 몽글이: 꽃바람·새싹) */}
      {plan && phase === 'fixing' && size.w > 0 && <FixFx w={size.w} h={size.h} ms={fixMs} />}
    </View>
  );
}

export default memo(PrankSection);

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  clip: { overflow: 'hidden' },
  graffiti: {
    fontFamily: FONT,
    fontWeight: '900',
    textShadowRadius: 10,
    textShadowOffset: { width: 0, height: 0 },
    letterSpacing: 1,
  },
  sticker: { position: 'absolute' },
  fog: { backgroundColor: 'rgba(220, 230, 240, 0.55)' },
  fogBlob: {
    position: 'absolute',
    borderRadius: 999,
    backgroundColor: 'rgba(245, 248, 255, 0.35)',
  },
  fogText: {
    fontFamily: FONT,
    fontWeight: '700',
    color: 'rgba(60, 70, 90, 0.75)',
    fontStyle: 'italic',
  },
  banner: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 6,
    elevation: 6,
  },
  bannerSmall: {
    top: 2,
    left: 2,
    right: 2,
    paddingVertical: 1,
    paddingHorizontal: 3,
    borderRadius: 2,
  },
  bannerText: { fontFamily: FONT, fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
  bannerTextSmall: { fontSize: 6 },
});

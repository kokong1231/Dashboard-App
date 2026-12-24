import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  cancelAnimation,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, FONTS } from '@/theme';
import PrankSection from './PrankFx';
import { corruptionLevel, onRepair, setSectionRect, Tier, tierOf } from '@/utils/sectionRects';
import { startAmbient } from '@/utils/ambient';

// 512px 타일(@2x → 256dp). 대부분 투명하고 밝은/어두운 입자와 가로 긁힘이 섞여 있다.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const NOISE = require('../assets/noise.png');
const TILE = 256;
const ROLL_H = 46;

const ORANGE = '#ff6a1a';

/** 오염 단계별 치지직 설정 — 단계가 오를수록 자주, 길게, 세게, 붉게 */
const TIERS: Record<
  Tier,
  { burst: number; rest: (seed: number) => number; power: number; color: string; pulseMs: number }
> = {
  0: {
    burst: 620,
    rest: seed => 6500 + ((seed * 2731) % 7000),
    power: 1,
    color: COLORS.green,
    pulseMs: 0,
  },
  1: {
    burst: 760,
    rest: () => 3000 + Math.random() * 1500,
    power: 1.35,
    color: COLORS.amber,
    pulseMs: 1400,
  },
  2: {
    burst: 950,
    rest: () => 1400 + Math.random() * 1000,
    power: 1.8,
    color: ORANGE,
    pulseMs: 760,
  },
  3: {
    burst: 1200,
    rest: () => 400 + Math.random() * 600,
    power: 2.4,
    color: COLORS.red,
    pulseMs: 360,
  },
};
const BADGE: Record<Tier, string> = { 0: '', 1: '▲ WARN', 2: '▲▲ CAUTION', 3: '▲▲▲ DANGER' };

interface GlitchViewProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** 섹션마다 다른 값을 주면 주기·위상이 어긋나 동시에 튀지 않는다. 캐릭터 이동 대상 식별자로도 쓴다. */
  seed?: number;
  /** 흔들림·노이즈·오염 경고·장난 덮개를 끈다 (마을 탭). 내용물은 다시 마운트되지 않는다. */
  hidden?: boolean;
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
 * 버스트 동안 스태틱 노이즈·롤링 바·수평 찢김·좌우 흔들림이 일어난다.
 * 후드 캐릭터가 3분 넘게 들르지 않으면 신호가 오염돼
 *  경고(호박색) → 주의(주황) → 위험(빨강) 으로 치지직이 점점 잦고 세지며,
 *  테두리·배지가 단계 색으로 깜빡인다. 캐릭터가 와서 패치하면 정상으로 돌아온다.
 */
function GlitchView({ children, style, seed = 0, hidden = false }: GlitchViewProps) {
  const [height, setHeight] = useState(0);
  const [tier, setTier] = useState<Tier>(0);
  const [repairing, setRepairing] = useState(false);
  const [showOk, setShowOk] = useState(false);
  const tierRef = useRef<Tier>(0);
  const repairRef = useRef(false);
  const kickRef = useRef<() => void>(() => {});
  const measureRef = useRef<View>(null);

  // 0→1 = 버스트 진행도. 0 또는 1에 머무는 동안은 꺼진 상태.
  const t = useSharedValue(0);
  const frames = useSharedValue(19);
  const power = useSharedValue(1);
  const pulse = useSharedValue(0);
  const prog = useSharedValue(0);
  const quiet = useSharedValue(hidden);
  useEffect(() => {
    quiet.set(hidden);
  }, [quiet, hidden]);

  // ── 캐릭터 이동 대상 등록 ───────────────────────────────────────────────────
  const measure = useCallback(() => {
    measureRef.current?.measureInWindow((x, y, w, h) => {
      // 숨겨진(전체화면 모드) 섹션은 크기가 0 이라 대상에서 빠진다
      setSectionRect(seed, w > 60 && h > 60 ? { x, y, w, h } : null);
    });
  }, [seed]);
  useEffect(() => () => setSectionRect(seed, null), [seed]);

  // ── 버스트 루프 ─────────────────────────────────────────────────────────────
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const run = () => {
      const cfg = TIERS[tierRef.current];
      const burst = repairRef.current ? 380 : cfg.burst;
      const rest = repairRef.current ? 500 + Math.random() * 400 : cfg.rest(seed);
      frames.set(Math.max(10, Math.round(burst / 32)));
      t.set(0);
      startAmbient(t, withTiming(1, { duration: burst, easing: Easing.linear }));
      timer = setTimeout(run, burst + rest);
    };
    kickRef.current = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(run, 120 + Math.random() * 400);
    };
    timer = setTimeout(run, 2500 + seed * 1100);
    return () => {
      if (timer) clearTimeout(timer);
      cancelAnimation(t);
    };
  }, [t, frames, seed]);

  // ── 오염 단계 감시 ─────────────────────────────────────────────────────────
  useEffect(() => {
    const tick = () => {
      if (repairRef.current) return;
      // 가려진 동안엔 정상으로 둔다 — 다시 보일 때 옛 경고가 잠깐 비치지 않게
      const next = hidden ? 0 : tierOf(corruptionLevel(seed));
      if (next === tierRef.current) return;
      const rising = next > tierRef.current;
      tierRef.current = next;
      setTier(next);
      if (rising) kickRef.current();
    };
    if (hidden) tick();
    const id = setInterval(tick, 2000);
    return () => clearInterval(id);
  }, [seed, hidden]);

  // 단계가 바뀌면 세기와 테두리 깜빡임 속도를 맞춘다
  useEffect(() => {
    const cfg = TIERS[tier];
    power.set(withTiming(repairing ? 0.6 : cfg.power, { duration: 400 }));
    cancelAnimation(pulse);
    pulse.set(0);
    const ms = repairing ? 500 : cfg.pulseMs;
    if (ms > 0) {
      startAmbient(
        pulse,
        withRepeat(withTiming(1, { duration: ms, easing: Easing.inOut(Easing.quad) }), -1, true),
      );
    }
  }, [tier, repairing, power, pulse]);

  // ── 패치 ───────────────────────────────────────────────────────────────────
  useEffect(
    () =>
      onRepair((id, durMs) => {
        if (id !== seed) return;
        repairRef.current = true;
        setRepairing(true);
        prog.set(0);
        startAmbient(prog, withTiming(1, { duration: durMs, easing: Easing.inOut(Easing.quad) }));
        startAmbient(power, withTiming(0.25, { duration: durMs }));
        kickRef.current();
        setTimeout(() => {
          repairRef.current = false;
          tierRef.current = 0;
          setTier(0);
          setRepairing(false);
          setShowOk(true);
          setTimeout(() => setShowOk(false), 1800);
        }, durMs);
      }),
    [seed, prog, power],
  );

  // 프레임 번호(정수) — 프레임이 바뀔 때만 아래 스타일들이 다시 계산된다
  const frame = useDerivedValue(() => {
    const on = t.value > 0 && t.value < 1;
    return on ? Math.floor(t.value * frames.value) + 1 + seed * 31 : 0;
  });

  const bodyStyle = useAnimatedStyle(() => {
    const k = frame.value;
    if (k === 0 || quiet.value) {
      return { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }] };
    }
    const p = power.value;
    const e = Math.sin(Math.PI * t.value); // 버스트 중앙에서 가장 강함
    const slip = rand(k, 3) > 0.82 - p * 0.06 ? (rand(k, 4) - 0.5) * 10 * p : 0; // 가끔 수직 동기가 풀림
    return {
      opacity: 1 - e * 0.38 * rand(k, 2) * Math.min(p, 1.6),
      transform: [{ translateX: (rand(k, 1) - 0.5) * 14 * e * p }, { translateY: slip }],
    };
  });

  const noiseStyle = useAnimatedStyle(() => {
    const k = frame.value;
    if (k === 0) return { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }] };
    const e = Math.sin(Math.PI * t.value);
    return {
      opacity: Math.min(0.9, 0.16 + e * (0.3 + rand(k, 7) * 0.22) * power.value),
      transform: [{ translateX: -rand(k, 5) * TILE }, { translateY: -rand(k, 6) * TILE }],
    };
  });

  const tintStyle = useAnimatedStyle(() => {
    const k = frame.value;
    if (k === 0) return { opacity: 0 };
    const e = Math.sin(Math.PI * t.value);
    return { opacity: e * (0.04 + rand(k, 15) * 0.12) * power.value };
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
      opacity: rand(k, 12) > 0.5 / power.value ? 0.5 : 0,
      transform: [{ translateY: rand(k, 13) * height }, { translateX: (rand(k, 14) - 0.5) * 90 }],
    };
  });

  // 위험 단계에선 버스트 중 NO SIGNAL 이 번쩍인다
  const lostStyle = useAnimatedStyle(() => {
    const k = frame.value;
    return { opacity: k !== 0 && rand(k, 16) > 0.45 ? 0.9 : 0 };
  });

  const pulseStyle = useAnimatedStyle(() => ({ opacity: 0.25 + pulse.value * 0.75 }));
  const progStyle = useAnimatedStyle(() => ({ width: `${prog.value * 100}%` }));

  const onLayout = (e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    if (h !== height) setHeight(h);
    measure();
    // 진입 슬라이드 애니메이션이 끝난 뒤 위치로 한 번 더 갱신
    setTimeout(measure, 1800);
  };

  const color = repairing ? COLORS.green : TIERS[tier].color;
  const alert = tier > 0 || repairing;

  return (
    <Animated.View style={[styles.root, style, bodyStyle]} onLayout={onLayout}>
      {/* 상대 펫의 장난이 걸리면 내용물이 뒤집히거나 낙서가 덮인다 */}
      <PrankSection seed={hidden ? -1 : seed}>{children}</PrankSection>
      <View
        ref={measureRef}
        collapsable={false}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        {!hidden && (
          <>
            <Animated.Image
              source={NOISE}
              resizeMode="repeat"
              fadeDuration={0}
              style={[styles.noise, noiseStyle]}
            />
            <Animated.View
              style={[StyleSheet.absoluteFill, { backgroundColor: color }, tintStyle]}
            />
            <Animated.View style={[styles.roll, rollStyle]} />
            <Animated.View style={[styles.tear, styles.tearA, tearAStyle]} />
            <Animated.View
              style={[styles.tear, styles.tearB, { backgroundColor: color }, tearBStyle]}
            />

            {tier === 3 && !repairing && (
              <Animated.View style={[styles.lostWrap, lostStyle]}>
                <Text style={styles.lost}>NO SIGNAL</Text>
              </Animated.View>
            )}

            {alert && (
              <Animated.View
                entering={FadeIn.duration(200)}
                exiting={FadeOut.duration(400)}
                style={[styles.frame, { borderColor: color }, pulseStyle]}
              />
            )}
            {alert && (
              <Animated.View
                entering={FadeIn.duration(200)}
                exiting={FadeOut.duration(300)}
                style={[styles.badge, { borderColor: color }, pulseStyle]}
              >
                <Text style={[styles.badgeText, { color }]}>
                  {repairing ? '⌁ PATCHING' : BADGE[tier]}
                </Text>
              </Animated.View>
            )}
            {repairing && (
              <View style={styles.progTrack}>
                <Animated.View style={[styles.progFill, progStyle]} />
              </View>
            )}
            {showOk && !alert && (
              <Animated.View
                entering={FadeIn.duration(150)}
                exiting={FadeOut.duration(600)}
                style={[styles.badge, styles.badgeOk]}
              >
                <Text style={[styles.badgeText, { color: COLORS.greenBright }]}>SIGNAL OK ✓</Text>
              </Animated.View>
            )}
          </>
        )}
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
  tearB: { height: 5 },
  frame: { ...StyleSheet.absoluteFillObject, borderWidth: 1.5 },
  badge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderWidth: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
  },
  badgeOk: { borderColor: COLORS.greenBright },
  badgeText: { fontFamily: FONTS.mono, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  lostWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  lost: {
    fontFamily: FONTS.mono,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 4,
    color: COLORS.red,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 10,
  },
  progTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: 'rgba(0, 255, 65, 0.15)',
  },
  progFill: { height: 3, backgroundColor: COLORS.greenBright },
});

export default memo(GlitchView);

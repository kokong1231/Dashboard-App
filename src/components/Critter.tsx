import React, { memo, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeOut,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, FONTS } from '@/theme';

// 섹션마다 다른 색의 몽글이
const BODY_COLORS = ['#C9A7FF', '#FFC4DD', '#A9D6FF', '#B9EFC9', '#FFE1A6'];
const GRAWLIX = ['#@!$', '&%#!', '@#$%?!', '!!@#', '$#*!', '?!#@', '♪~', '…?', '!!'];
const SLEEPY = ['zZ', '…', '♡'];

const W = 30; // 몸 폭
const H = 26; // 몸 높이
const STAGE_H = 64; // 말풍선까지 포함한 영역 높이

type Mode = 'idle' | 'walk' | 'sit' | 'talk' | 'down';

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

/**
 * 섹션 하단을 뛰어다니는 작은 캐릭터.
 * 걷기·달리기·앉기·#@!$ 말하기를 무작위로 반복하고, 누르면 "띵!" 하고 쓰러졌다가 일어난다.
 */
function Critter({ seed = 0 }: { seed?: number }) {
  const [width, setWidth] = useState(0);
  const [mode, setMode] = useState<Mode>('idle');
  const [bubble, setBubble] = useState<string | null>(null);
  const color = BODY_COLORS[seed % BODY_COLORS.length];

  const x = useSharedValue(0);
  const hop = useSharedValue(0);
  const squish = useSharedValue(0);
  const rot = useSharedValue(0);
  const face = useSharedValue(1);

  const widthRef = useRef(0);
  const knockRef = useRef<() => void>(() => {});

  useEffect(() => {
    widthRef.current = width;
  }, [width]);

  // ── 행동 루프: 폭이 정해지면 한 번 시작 ─────────────────────────────────────
  const started = width > 0;
  useEffect(() => {
    if (!started) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pos = rand(4, Math.max(4, widthRef.current - W - 8));
    let down = false;
    x.set(pos);

    const later = (fn: () => void, ms: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(fn, ms);
    };
    const stopHop = () => {
      cancelAnimation(hop);
      hop.set(withTiming(0, { duration: 120 }));
    };

    const next = () => {
      if (down) return;
      const maxX = Math.max(4, widthRef.current - W - 8);
      const r = Math.random();

      if (r < 0.45) {
        // 걷기(가끔 달리기)
        const run = Math.random() < 0.3;
        const target = rand(4, maxX);
        const dur = Math.max(300, (Math.abs(target - pos) / (run ? 95 : 34)) * 1000);
        face.set(target < pos ? -1 : 1);
        setMode('walk');
        setBubble(run && Math.random() < 0.5 ? pick(GRAWLIX) : null);
        hop.set(withRepeat(withTiming(1, { duration: run ? 130 : 230 }), -1, true));
        x.set(withTiming(target, { duration: dur, easing: Easing.linear }));
        later(() => {
          pos = target;
          stopHop();
          setBubble(null);
          setMode('idle');
          later(next, rand(400, 1600));
        }, dur);
      } else if (r < 0.7) {
        // 앉아서 쉬기
        setMode('sit');
        squish.set(withSpring(1, { damping: 12 }));
        setBubble(Math.random() < 0.4 ? pick(SLEEPY) : null);
        later(() => {
          squish.set(withSpring(0, { damping: 10 }));
          setBubble(null);
          setMode('idle');
          later(next, rand(500, 1500));
        }, rand(3500, 8000));
      } else if (r < 0.92) {
        // 투덜투덜 말하기
        setMode('talk');
        setBubble(pick(GRAWLIX));
        hop.set(
          withSequence(
            withTiming(1, { duration: 120 }),
            withTiming(0, { duration: 160 }),
            withTiming(0.6, { duration: 110 }),
            withTiming(0, { duration: 140 }),
          ),
        );
        later(() => {
          setBubble(null);
          setMode('idle');
          later(next, rand(600, 1800));
        }, rand(1800, 2800));
      } else {
        // 제자리 점프
        hop.set(withSequence(withTiming(1.6, { duration: 180 }), withTiming(0, { duration: 220 })));
        later(next, rand(900, 1800));
      }
    };

    // 누르면 띵! 하고 벌러덩
    knockRef.current = () => {
      if (down) return;
      down = true;
      cancelAnimation(x);
      pos = x.get();
      stopHop();
      squish.set(withTiming(0, { duration: 80 }));
      setMode('down');
      setBubble('띵!');
      const f = face.get();
      rot.set(
        withSequence(
          withTiming(-12 * f, { duration: 70 }),
          withSpring(-90 * f, { damping: 7, stiffness: 160 }),
        ),
      );
      later(() => {
        setBubble('@#$!');
        rot.set(withSpring(0, { damping: 9 }));
        hop.set(withSequence(withTiming(1.2, { duration: 160 }), withTiming(0, { duration: 200 })));
        later(() => {
          down = false;
          setBubble(null);
          setMode('idle');
          later(next, rand(500, 1200));
        }, 1100);
      }, 2300);
    };

    later(next, 800 + ((seed * 900) % 4000));
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [started, seed, x, hop, squish, rot, face]);

  const knock = () => knockRef.current();

  // ── 스타일 ─────────────────────────────────────────────────────────────────
  const moverStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: -hop.value * 5 }],
  }));
  const bodyStyle = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${rot.value}deg` },
      { scaleX: face.value * (1 + squish.value * 0.12) },
      { scaleY: 1 - squish.value * 0.2 },
    ],
  }));
  const leftFoot = useAnimatedStyle(() => ({
    opacity: 1 - squish.value,
    transform: [{ translateY: -hop.value * 2.5 }],
  }));
  const rightFoot = useAnimatedStyle(() => ({
    opacity: 1 - squish.value,
    transform: [{ translateY: -hop.value * 1.2 }],
  }));

  const eyes =
    mode === 'down' ? (
      <>
        <Text style={[styles.xEye, { left: 6 }]}>×</Text>
        <Text style={[styles.xEye, { right: 6 }]}>×</Text>
      </>
    ) : mode === 'sit' ? (
      <>
        <View style={[styles.sleepEye, { left: 7 }]} />
        <View style={[styles.sleepEye, { right: 7 }]} />
      </>
    ) : (
      <>
        <View style={[styles.eye, { left: 8 }]} />
        <View style={[styles.eye, { right: 8 }]} />
      </>
    );

  return (
    <View
      style={styles.stage}
      pointerEvents="box-none"
      onLayout={e => setWidth(e.nativeEvent.layout.width)}
    >
      {width > 0 && (
        <Animated.View style={[styles.mover, moverStyle]} pointerEvents="box-none">
          {bubble ? (
            <Animated.View
              key={bubble}
              entering={ZoomIn.springify().damping(12)}
              exiting={FadeOut.duration(150)}
              style={[styles.bubble, mode === 'down' && styles.bubbleDing]}
              pointerEvents="none"
            >
              <Text style={[styles.bubbleText, mode === 'down' && styles.bubbleDingText]}>
                {bubble}
              </Text>
              <View style={[styles.tail, mode === 'down' && styles.tailDing]} />
            </Animated.View>
          ) : null}

          {mode === 'down' && (
            <Animated.Text entering={ZoomIn} style={styles.stars} pointerEvents="none">
              ✦ ✧ ✦
            </Animated.Text>
          )}

          <Pressable onPress={knock} hitSlop={10}>
            <Animated.View style={[styles.critter, bodyStyle]}>
              {/* 귀 */}
              <View style={[styles.ear, { left: 6, backgroundColor: color }]} />
              <View style={[styles.ear, { right: 6, backgroundColor: color }]} />
              {/* 몸 */}
              <View style={[styles.body, { backgroundColor: color }]}>
                {eyes}
                <View style={[styles.blush, { left: 3 }]} />
                <View style={[styles.blush, { right: 3 }]} />
                <View style={styles.mouth} />
              </View>
              {/* 발 */}
              <Animated.View style={[styles.foot, { left: 7, backgroundColor: color }, leftFoot]} />
              <Animated.View
                style={[styles.foot, { right: 7, backgroundColor: color }, rightFoot]}
              />
            </Animated.View>
          </Pressable>
        </Animated.View>
      )}
    </View>
  );
}

export default memo(Critter);

const styles = StyleSheet.create({
  stage: { position: 'absolute', left: 0, right: 0, bottom: 2, height: STAGE_H },
  mover: { position: 'absolute', left: 0, bottom: 0, width: W, alignItems: 'center' },

  critter: { width: W, height: H + 8, transformOrigin: 'bottom' },
  ear: {
    position: 'absolute',
    top: 0,
    width: 7,
    height: 11,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
  },
  body: {
    position: 'absolute',
    top: 6,
    left: 0,
    width: W,
    height: H - 2,
    borderTopLeftRadius: 15,
    borderTopRightRadius: 15,
    borderBottomLeftRadius: 11,
    borderBottomRightRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  eye: {
    position: 'absolute',
    top: 8,
    width: 3.5,
    height: 4.5,
    borderRadius: 2,
    backgroundColor: '#2A1840',
  },
  sleepEye: {
    position: 'absolute',
    top: 10,
    width: 5,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: '#2A1840',
  },
  xEye: {
    position: 'absolute',
    top: 3,
    fontSize: 10,
    fontWeight: '900',
    color: '#2A1840',
    lineHeight: 12,
  },
  blush: {
    position: 'absolute',
    top: 13,
    width: 5,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,110,150,0.55)',
  },
  mouth: {
    position: 'absolute',
    top: 13,
    left: W / 2 - 3,
    width: 5,
    height: 3,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: '#2A1840',
  },
  foot: { position: 'absolute', bottom: 0, width: 7, height: 5, borderRadius: 3 },

  bubble: {
    position: 'absolute',
    bottom: H + 14,
    minWidth: 30,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 9,
    backgroundColor: COLORS.white,
    alignItems: 'center',
  },
  bubbleDing: { backgroundColor: COLORS.warning },
  bubbleText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  bubbleDingText: { color: COLORS.white, fontSize: 11 },
  tail: {
    position: 'absolute',
    bottom: -4,
    width: 0,
    height: 0,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderTopWidth: 5,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: COLORS.white,
  },
  tailDing: { borderTopColor: COLORS.warning },
  stars: {
    position: 'absolute',
    bottom: H + 2,
    fontSize: 9,
    color: '#FFE27A',
    letterSpacing: 1,
  },
});

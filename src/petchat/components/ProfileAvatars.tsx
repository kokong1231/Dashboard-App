import React, { memo, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Rect } from 'react-native-svg';
import { COLORS, FONTS } from '@/theme';
import {
  BODY as HOOD_BODY,
  EYES_X as HOOD_EYES_X,
  EYE_ROW as HOOD_EYE_ROW,
  PALETTE as HOOD_PAL,
  Px,
  STRINGS as HOOD_STRINGS,
  TIPS_A as HOOD_TIPS_A,
  TIPS_B as HOOD_TIPS_B,
} from '@/components/HoloCritter';
import {
  BODY as MONG_BODY,
  EYES as MONG_EYES,
  HEM_A,
  HEM_B,
  HEM_Y,
  PALETTE as MONG_PAL,
} from '@/components/CrossLinkGuest';

// ── 채팅 프로필 자리의 태블릿 대시보드 캐릭터 ───────────────────────────────
// ohs(main) = 대시보드 섹션을 넘나드는 홀로그램 후드 캐릭터
// jin       = jin 대시보드에서 사는 우주 헬멧 몽글이
// 프로필 사진처럼 네모 칸 안에서 숨 쉬고 깜빡이며, 새 메시지·놀기·탭에 반응한다.

export const AVATAR = 44;
const SPRITE = 36;
const U = SPRITE / 16; // 스프라이트 한 칸 (dp)

const HOOD_TALK = ['>_', 'ack', 'tx ▶', '200 OK', 'sync…', 'lgtm', '♪'];
const MONG_TALK = ['♪', '!!', '헤헤', '왔어?', '~♡', '뿅'];

/** 한 줄의 같은 색 픽셀을 하나의 사각형으로 (분수 배율 이음새는 살짝 겹쳐 막는다) */
function rowRects(row: string, y: number, pal: Record<string, string>, keyBase: string) {
  const out: React.ReactNode[] = [];
  let i = 0;
  while (i < row.length) {
    const ch = row[i];
    let j = i;
    while (j < row.length && row[j] === ch) j++;
    if (ch !== '.' && pal[ch]) {
      out.push(
        <Rect
          key={`${keyBase}-${y}-${i}`}
          x={i}
          y={y}
          width={j - i + 0.04}
          height={1.04}
          fill={pal[ch]}
        />,
      );
    }
    i = j;
  }
  return out;
}

function pxRects(pts: Px[] | [number, number][], color: (c?: string) => string, keyBase: string) {
  return pts.map((p, i) => (
    <Rect
      key={`${keyBase}-${i}`}
      x={p[0]}
      y={p[1]}
      width={1.04}
      height={1.04}
      fill={color((p as Px)[2])}
    />
  ));
}

const HoodBody = memo(function HoodBody() {
  return (
    <Svg width={SPRITE} height={SPRITE} viewBox="0 0 16 16">
      {HOOD_BODY.flatMap((r, y) => rowRects(r, y, HOOD_PAL, 'h'))}
      {pxRects(HOOD_STRINGS, c => HOOD_PAL[c ?? 's'], 's')}
    </Svg>
  );
});

const HoodTips = memo(function HoodTips({ which }: { which: 'a' | 'b' }) {
  return (
    <Svg width={SPRITE} height={SPRITE} viewBox="0 0 16 16">
      {pxRects(which === 'a' ? HOOD_TIPS_A : HOOD_TIPS_B, c => HOOD_PAL[c ?? 't'], which)}
    </Svg>
  );
});

const MongBody = memo(function MongBody() {
  return (
    <Svg width={SPRITE} height={SPRITE} viewBox="0 0 16 16">
      {MONG_BODY.flatMap((r, y) => rowRects(r, y, MONG_PAL, 'm'))}
    </Svg>
  );
});

const MongHem = memo(function MongHem({ row }: { row: string }) {
  return (
    <Svg width={SPRITE} height={SPRITE} viewBox="0 0 16 16">
      {rowRects(row, HEM_Y, MONG_PAL, 'hem')}
    </Svg>
  );
});

const MongEyes = memo(function MongEyes({ asleep }: { asleep: boolean }) {
  return (
    <Svg width={SPRITE} height={SPRITE} viewBox="0 0 16 16">
      {asleep
        ? // 잠든 눈 — 가로 한 줄
          [5, 10].map(x => (
            <Rect key={x} x={x - 0.5} y={8} width={2} height={1} fill={MONG_PAL.e} />
          ))
        : pxRects(MONG_EYES, () => MONG_PAL.e, 'e')}
    </Svg>
  );
});

// ── 공통 반응 ────────────────────────────────────────────────────────────────

function useAvatarMotion(seed: number) {
  const bob = useSharedValue(0);
  const hop = useSharedValue(0);
  const squash = useSharedValue(0);
  const blink = useSharedValue(0);
  const wiggle = useSharedValue(0);
  const jitter = useSharedValue(0);

  useEffect(() => {
    // 아바타마다 박자를 살짝 다르게 — 목록이 한꺼번에 똑같이 흔들리지 않게
    const period = 1700 + (seed % 7) * 90;
    bob.value = withDelay(
      seed % 600,
      withRepeat(withTiming(1, { duration: period, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
    blink.value = withDelay(
      (seed * 37) % 2500,
      withRepeat(
        withSequence(
          withTiming(0, { duration: 2600 + (seed % 5) * 400 }),
          withTiming(1, { duration: 70 }),
          withTiming(0, { duration: 90 }),
        ),
        -1,
      ),
    );
    wiggle.value = withRepeat(withTiming(1, { duration: 520 }), -1, true);
  }, [bob, blink, wiggle, seed]);

  const react = () => {
    hop.value = withSequence(
      withTiming(-7, { duration: 150, easing: Easing.out(Easing.quad) }),
      withTiming(0, { duration: 170, easing: Easing.in(Easing.quad) }),
      withTiming(-3, { duration: 110 }),
      withTiming(0, { duration: 120 }),
    );
    squash.value = withSequence(
      withTiming(1, { duration: 120 }),
      withTiming(-0.6, { duration: 160 }),
      withTiming(0, { duration: 200 }),
    );
    jitter.value = withSequence(
      withTiming(1, { duration: 40 }),
      withTiming(-1, { duration: 40 }),
      withTiming(0.5, { duration: 40 }),
      withTiming(0, { duration: 60 }),
    );
  };

  return { bob, hop, squash, blink, wiggle, jitter, react };
}

interface AvatarProps {
  /** 바뀌면 한 번 반응 (새 메시지 · 놀기) */
  reactKey?: number;
  /** 메시지 시각 — 막 도착한 메시지의 아바타면 처음 그려질 때 반응 */
  bornAt?: number;
  /** 연결이 없을 때 — 졸거나 흐려진다 */
  asleep?: boolean;
  seed: number;
}

function useReactTriggers(
  react: () => void,
  say: () => void,
  { reactKey, bornAt }: Pick<AvatarProps, 'reactKey' | 'bornAt'>,
) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      if (bornAt != null && Date.now() - bornAt < 5000) {
        react();
        say();
      }
      return;
    }
    react();
    say();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reactKey]);
}

function usePop(lines: string[]) {
  const [pop, setPop] = useState<{ text: string; key: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const say = () => {
    if (timer.current) clearTimeout(timer.current);
    setPop({ text: lines[Math.floor(Math.random() * lines.length)], key: Date.now() });
    timer.current = setTimeout(() => setPop(null), 1300);
  };
  return { pop, say };
}

function PopText({ text, tone }: { text: string; tone: 'hood' | 'mong' }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withTiming(1, { duration: 1200, easing: Easing.out(Easing.cubic) });
  }, [t]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value < 0.75 ? 1 : 1 - (t.value - 0.75) / 0.25,
    transform: [{ translateY: -t.value * 12 }],
  }));
  return (
    <Animated.View style={[styles.pop, style]} pointerEvents="none">
      <Text style={[styles.popText, tone === 'hood' ? styles.popHood : styles.popMong]}>
        {text}
      </Text>
    </Animated.View>
  );
}

// ── ohs (main) — 홀로그램 후드 ────────────────────────────────────────────────

export const HoodAvatar = memo(function HoodAvatar(props: AvatarProps) {
  const m = useAvatarMotion(props.seed);
  const { pop, say } = usePop(HOOD_TALK);
  const scan = useSharedValue(0);
  const glow = useSharedValue(0);

  useEffect(() => {
    scan.value = withRepeat(withTiming(1, { duration: 2400, easing: Easing.linear }), -1);
    glow.value = withRepeat(
      withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [scan, glow]);

  const react = () => {
    m.react();
    // 눈빛이 번쩍했다가 다시 숨 쉬듯
    glow.set(
      withSequence(
        withTiming(1.6, { duration: 120 }),
        withTiming(0.5, { duration: 700 }),
        withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) }), -1, true),
      ),
    );
  };
  useReactTriggers(react, say, props);

  const body = useAnimatedStyle(() => ({
    opacity: props.asleep ? 0.45 : 0.9 + m.bob.value * 0.1,
    transform: [
      { translateX: m.jitter.value * 2 },
      { translateY: m.hop.value + m.bob.value * 1.5 },
      { scaleY: 1 - m.squash.value * 0.08 },
      { scaleX: 1 + m.squash.value * 0.06 },
    ],
  }));
  const eyes = useAnimatedStyle(() => ({
    opacity: (props.asleep ? 0.25 : 0.65 + glow.value * 0.35) * (1 - m.blink.value * 0.85),
    transform: [{ scaleY: 1 - m.blink.value * 0.8 }],
  }));
  const tipsA = useAnimatedStyle(() => ({ opacity: m.wiggle.value < 0.5 ? 1 : 0 }));
  const tipsB = useAnimatedStyle(() => ({ opacity: m.wiggle.value < 0.5 ? 0 : 1 }));
  const scanStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: scan.value * AVATAR }],
    opacity: props.asleep ? 0 : 0.5,
  }));

  return (
    <Pressable
      onPress={() => {
        react();
        say();
      }}
      hitSlop={6}
      style={styles.wrap}
    >
      <View style={[styles.frame, styles.frameHood]}>
        <Animated.View style={[styles.sprite, body]}>
          <HoodBody />
          <Animated.View style={[StyleSheet.absoluteFill, tipsA]}>
            <HoodTips which="a" />
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, tipsB]}>
            <HoodTips which="b" />
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, eyes]} pointerEvents="none">
            {HOOD_EYES_X.map(x => (
              <React.Fragment key={x}>
                <View
                  style={[styles.hoodHalo, { left: x * U - 2.5, top: HOOD_EYE_ROW * U - 2.5 }]}
                />
                <View style={[styles.hoodEye, { left: x * U, top: HOOD_EYE_ROW * U }]} />
              </React.Fragment>
            ))}
          </Animated.View>
        </Animated.View>
        <Animated.View style={[styles.scan, scanStyle]} pointerEvents="none" />
      </View>
      {pop && <PopText key={pop.key} text={pop.text} tone="hood" />}
    </Pressable>
  );
});

// ── jin — 우주 헬멧 몽글이 ────────────────────────────────────────────────────

export const MongAvatar = memo(function MongAvatar(props: AvatarProps) {
  const m = useAvatarMotion(props.seed + 3);
  const { pop, say } = usePop(props.asleep ? ['zZ', '…'] : MONG_TALK);
  useReactTriggers(m.react, say, props);

  const body = useAnimatedStyle(() => ({
    opacity: props.asleep ? 0.5 : 1,
    transform: [
      { translateY: m.hop.value + (props.asleep ? 1 : m.bob.value * 2) },
      { rotate: `${m.jitter.value * 8}deg` },
      { scaleY: 1 - m.squash.value * 0.12 },
      { scaleX: 1 + m.squash.value * 0.1 },
    ],
  }));
  const eyes = useAnimatedStyle(() => ({
    transform: [{ scaleY: props.asleep ? 1 : 1 - m.blink.value * 0.85 }],
  }));
  const hemA = useAnimatedStyle(() => ({ opacity: m.wiggle.value < 0.5 ? 1 : 0 }));
  const hemB = useAnimatedStyle(() => ({ opacity: m.wiggle.value < 0.5 ? 0 : 1 }));

  return (
    <Pressable
      onPress={() => {
        m.react();
        say();
      }}
      hitSlop={6}
      style={styles.wrap}
    >
      <View style={[styles.frame, styles.frameMong]}>
        <Animated.View style={[styles.sprite, body]}>
          <MongBody />
          <Animated.View style={[StyleSheet.absoluteFill, hemA]}>
            <MongHem row={HEM_A} />
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, hemB]}>
            <MongHem row={HEM_B} />
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, eyes]}>
            <MongEyes asleep={!!props.asleep} />
          </Animated.View>
        </Animated.View>
      </View>
      {pop && <PopText key={pop.key} text={pop.text} tone="mong" />}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  wrap: { width: AVATAR, alignItems: 'center' },
  frame: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: 8,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  frameHood: { borderColor: COLORS.border, backgroundColor: '#010a04' },
  frameMong: { borderColor: 'rgba(201, 167, 255, 0.55)', backgroundColor: '#120b1f' },
  sprite: { width: SPRITE, height: SPRITE, marginTop: 4 },
  hoodHalo: {
    position: 'absolute',
    width: 2 * U + 5,
    height: U + 5,
    borderRadius: 4,
    backgroundColor: 'rgba(57, 255, 20, 0.32)',
  },
  hoodEye: {
    position: 'absolute',
    width: 2 * U,
    height: U,
    borderRadius: 1,
    backgroundColor: '#c8ffd6',
  },
  scan: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: COLORS.green,
  },
  pop: {
    position: 'absolute',
    top: -14,
    left: -20,
    right: -20,
    alignItems: 'center',
  },
  popText: { fontFamily: FONTS.mono, fontSize: 11 },
  popHood: { color: COLORS.greenBright },
  popMong: { color: '#FFC4DA' },
});

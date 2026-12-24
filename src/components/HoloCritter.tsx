import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeOut,
  SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, FONTS } from '@/theme';
import {
  blockedRects,
  corruptionLevel,
  isSectionBlocked,
  markVisited,
  onBlockChange,
  repairSection,
  SectionRect,
  sectionRects,
} from '@/utils/sectionRects';
import { DiagLevel, DiagLine, runDiagnostics, summarize } from '@/utils/diagnostics';
import { useMediaStore } from '@/store/useMediaStore';
import { LIVE_LINK_SECTION, useCrossLinkStore } from '@/store/useCrossLinkStore';
import { usePrankStore } from '@/store/usePrankStore';
import { startAmbient } from '@/utils/ambient';

// ── 도트 스프라이트 ───────────────────────────────────────────────────────────
// 후드를 푹 눌러쓴 동그란 머리. 몸 없이 머리만 홀로그램으로 투사된다. 16×16 픽셀, 한 픽셀 = P dp.
// . 투명  o 외곽선  k 후드  h 후드 반사광  d 후드 안쪽 그늘  f 얼굴 자리의 깊은 그림자  v 턱 쪽 옅은 그림자
// 얼굴은 후드 그림자에 가려 있고, 그 안에서 네온 초록 눈만 은은하게 빛난다.

const P = 3;
export const BODY = [
  '.....oooooo.....',
  '...ookkkkkkoo...',
  '..okhhkkkkkkko..',
  '.okhkkkkkkkkkko.',
  '.okhkddddddkkko.',
  'okhddffffffddkko',
  'okdffffffffffdko',
  'okdffffffffffdko',
  'okdffffffffffdko',
  'okdffffffffffdko',
  'okkdvvvvvvvvdkko',
  '.okkddddddddkko.',
  '.okkkkkkkkkkkko.',
  '..ookkkkkkkkoo..',
  '....oooooooo....',
];

const SPRITE_W = 16 * P;
const SPRITE_H = 16 * P;

// 홀로그램 톤 — 반투명 초록 위에 밝은 외곽선
export const PALETTE: Record<string, string> = {
  o: '#39ff14',
  k: 'rgba(0, 200, 80, 0.38)',
  h: 'rgba(140, 255, 180, 0.75)',
  d: 'rgba(0, 80, 35, 0.6)',
  f: 'rgba(0, 6, 2, 0.96)',
  v: 'rgba(0, 34, 14, 0.92)',
  s: '#b8ffd0',
  t: '#00ffff',
};

export type Px = [number, number, string];
const px = (pts: [number, number][], c: string): Px[] => pts.map(([x, y]): Px => [x, y, c]);

// 후드 끈 — 두 프레임을 번갈아 보여 살랑이게
export const STRINGS = px(
  [
    [5, 12],
    [10, 12],
    [5, 13],
    [10, 13],
    [5, 14],
    [10, 14],
  ],
  's',
);
export const TIPS_A = px(
  [
    [5, 15],
    [10, 15],
  ],
  't',
);
export const TIPS_B = px(
  [
    [4, 15],
    [11, 15],
  ],
  't',
);

/** 같은 색이 이어지는 픽셀은 하나의 View 로 합쳐 뷰 개수를 줄인다 */
function PixelRow({ row, y, color }: { row: string; y: number; color?: string }) {
  const runs: React.ReactNode[] = [];
  let i = 0;
  while (i < row.length) {
    const ch = row[i];
    // 단색 잔상(color)일 땐 투명이 아닌 픽셀을 모두 한 덩어리로 본다
    const keyOf = (c: string) => (color && c !== '.' ? '#' : c);
    let j = i;
    while (j < row.length && keyOf(row[j]) === keyOf(ch)) j++;
    if (ch !== '.') {
      runs.push(
        <View
          key={i}
          style={{
            position: 'absolute',
            left: i * P,
            top: y * P,
            width: (j - i) * P,
            height: P,
            backgroundColor: color ?? PALETTE[ch],
          }}
        />,
      );
    }
    i = j;
  }
  return <>{runs}</>;
}

function Pixels({ pts }: { pts: Px[] }) {
  return (
    <>
      {pts.map(([x, y, c]) => (
        <View
          key={`${x}-${y}`}
          style={{
            position: 'absolute',
            left: x * P,
            top: y * P,
            width: P,
            height: P,
            backgroundColor: PALETTE[c],
          }}
        />
      ))}
    </>
  );
}

/**
 * 몸짓이 제자리로 돌아오는 스프링. 기본 정지 임계값(6e-9)으로는 눈에 안 보이는 떨림을
 * 10초 가까이 계산하므로, 진폭이 1% 아래로 줄면 끝낸다.
 */
function settleSpring(sv: SharedValue<number>, to: number, damping: number) {
  startAmbient(sv, withSpring(to, { damping, energyThreshold: 1e-4 }));
}

/** 결정적 난수 (0~1) */
function rnd(k: number, salt: number): number {
  'worklet';
  const v = Math.sin(k * 12.9898 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

// 슬라이스 글리치 — 가로 띠 셋이 따로 어긋난다
const BANDS: [number, number][] = [
  [0, 5],
  [5, 10],
  [10, 16],
];

// ── 그림자 속 네온 눈 ─────────────────────────────────────────────────────────
// 후드 그림자 안에서 가로로 긴 초록 눈 두 개가 은은하게 숨 쉬듯 빛난다.
export const EYE_ROW = 8;
export const EYES_X = [5, 9];

interface EyeVals {
  eye: SharedValue<number>;
  blink: SharedValue<number>;
  /** -1..1 좌우 시선 (점검할 때 훑어본다) */
  lookX: SharedValue<number>;
  /** 0..1 아래로 내려다보기 (노트북 화면) */
  lookDown: SharedValue<number>;
}

function EyeGlow({
  eye,
  blink,
  lookX,
  lookDown,
  clk,
  glitch,
}: EyeVals & {
  clk: SharedValue<number>;
  glitch: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const k = Math.floor(clk.value * 180);
    const breathe = 0.88 + 0.12 * Math.sin(clk.value * Math.PI * 2 * 4);
    // 글리치가 잦을수록(당황) 눈빛도 지직 끊긴다
    const cut = rnd(k, 60) < glitch.value * 0.6 ? 0.25 : 1;
    return {
      opacity: eye.value * breathe * cut,
      transform: [
        { translateX: lookX.value * P },
        { translateY: lookDown.value * 1.5 },
        // 내려다볼 땐 눈을 가늘게 뜬다
        { scaleY: (1 - blink.value * 0.8) * (1 - lookDown.value * 0.3) },
      ],
    };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
      {EYES_X.map(x => (
        <React.Fragment key={x}>
          <View style={[styles.eyeHalo, { left: x * P - 4, top: EYE_ROW * P - 4 }]} />
          <View style={[styles.eyeCore, { left: x * P, top: EYE_ROW * P }]} />
        </React.Fragment>
      ))}
    </Animated.View>
  );
}

const Band = memo(function Band({
  from,
  to,
  tipsB,
  index,
  clk,
  glitch,
  eye,
  blink,
  lookX,
  lookDown,
}: EyeVals & {
  from: number;
  to: number;
  tipsB: SharedValue<number>;
  index: number;
  clk: SharedValue<number>;
  glitch: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const k = Math.floor(clk.value * 180);
    const on = rnd(k, 2) < glitch.value;
    return {
      transform: [
        { translateX: on && rnd(k, 3 + index) > 0.35 ? (rnd(k, 7 + index) - 0.5) * 9 : 0 },
      ],
    };
  });
  const tipA = useAnimatedStyle(() => ({ opacity: tipsB.value < 0.5 ? 1 : 0 }));
  const tipB = useAnimatedStyle(() => ({ opacity: tipsB.value < 0.5 ? 0 : 1 }));
  const inBand = (p: Px) => p[1] >= from && p[1] < to;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      {BODY.slice(from, to).map((r, i) => (
        <PixelRow key={i} row={r} y={from + i} />
      ))}
      <Pixels pts={STRINGS.filter(inBand)} />
      {EYE_ROW >= from && EYE_ROW < to && (
        <EyeGlow
          eye={eye}
          blink={blink}
          lookX={lookX}
          lookDown={lookDown}
          clk={clk}
          glitch={glitch}
        />
      )}
      {to > 15 && (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, tipA]}>
            <Pixels pts={TIPS_A} />
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, tipB]}>
            <Pixels pts={TIPS_B} />
          </Animated.View>
        </>
      )}
    </Animated.View>
  );
});

/** 색 분리(RGB split) 잔상 — 글리치 순간에만 보인다 */
const Ghost = memo(function Ghost({
  color,
  dir,
  clk,
  glitch,
}: {
  color: string;
  dir: 1 | -1;
  clk: SharedValue<number>;
  glitch: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const k = Math.floor(clk.value * 180);
    const on = rnd(k, 2) < glitch.value;
    return {
      opacity: on ? 0.55 : 0.1,
      transform: [{ translateX: dir * (on ? 1.5 + rnd(k, 20) * 3 : 1) }],
    };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      {BODY.map((r, y) => (
        <PixelRow key={y} row={r} y={y} color={color} />
      ))}
    </Animated.View>
  );
});

// ── 투사 빔 ──────────────────────────────────────────────────────────────────
// 아래 작은 투사기에서 올라오는 옅은 빛 띠와, 빔을 타고 올라가는 비트 입자

const BEAM_ROWS = 5;
const BEAM_H = 16;

function BeamRow({
  i,
  beam,
  clk,
}: {
  i: number;
  beam: SharedValue<number>;
  clk: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const k = Math.floor(clk.value * 180);
    return { opacity: beam.value * (0.1 + 0.12 * rnd(k, 30 + i)) };
  });
  const w = 14 + (SPRITE_W - 18) * (1 - i / (BEAM_ROWS - 1));
  return (
    <Animated.View
      style={[
        styles.beamRow,
        { top: (i * BEAM_H) / BEAM_ROWS, width: w, left: (SPRITE_W - w) / 2 },
        style,
      ]}
    />
  );
}

const BIT_X = [0.36, 0.58, 0.46, 0.66];

function Bit({
  index,
  flow,
  beam,
}: {
  index: number;
  flow: SharedValue<number>;
  beam: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const ph = (flow.value + index / 4) % 1;
    return {
      opacity: (1 - ph) * beam.value * 0.9,
      transform: [{ translateY: -ph * (BEAM_H + 6) }],
    };
  });
  return <Animated.View style={[styles.bit, { left: BIT_X[index] * SPRITE_W }, style]} />;
}

// ── 패치 연출 ────────────────────────────────────────────────────────────────

const LAPTOP_P = 2;
// 캐릭터 쪽을 향해 펼친 노트북을 뒤에서 본 모습 — 우리에겐 뚜껑 뒷면과 받침 뒤끝만 보이고,
// 화면 빛은 뚜껑 위로 새어 나와 캐릭터 얼굴을 비춘다.
const LAPTOP = [
  '..' + 'o'.repeat(12) + '..',
  '..oh' + 'm'.repeat(9) + 'o..',
  '.oh' + 'm'.repeat(11) + 'o.',
  '.o' + 'm'.repeat(5) + 'll' + 'm'.repeat(5) + 'o.',
  '.o' + 'm'.repeat(5) + 'll' + 'm'.repeat(5) + 'o.',
  '.o' + 'm'.repeat(12) + 'o.',
  '.' + 'o'.repeat(14) + '.',
  'o' + 'd'.repeat(14) + 'o',
  '.' + 'o'.repeat(14) + '.',
];
const LAPTOP_PAL: Record<string, string> = {
  o: '#39ff14',
  m: 'rgba(28, 78, 48, 0.96)', // 뚜껑 뒷면
  h: 'rgba(120, 220, 160, 0.7)', // 뒷면 반사광
  l: 'rgba(140, 255, 180, 0.35)', // 뒷면 로고 (빛나지 않음)
  d: 'rgba(0, 40, 18, 0.95)', // 받침 뒤끝
};

function LaptopRow({ row, y }: { row: string; y: number }) {
  const runs: React.ReactNode[] = [];
  let i = 0;
  while (i < row.length) {
    const ch = row[i];
    let j = i;
    while (j < row.length && row[j] === ch) j++;
    if (ch !== '.') {
      runs.push(
        <View
          key={i}
          style={{
            position: 'absolute',
            left: i * LAPTOP_P,
            top: y * LAPTOP_P,
            width: (j - i) * LAPTOP_P,
            height: LAPTOP_P,
            backgroundColor: LAPTOP_PAL[ch],
          }}
        />,
      );
    }
    i = j;
  }
  return <>{runs}</>;
}

const CODE_BITS = ['0', '1', '{}', '</>', ';'];

function CodeBit({ index, flow }: { index: number; flow: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const ph = (flow.value * 0.7 + index / CODE_BITS.length) % 1;
    return {
      opacity: Math.min(1, ph * 6) * (1 - ph),
      transform: [
        { translateY: -ph * 34 },
        { translateX: (index % 2 ? 1 : -1) * (6 + index * 3) * ph },
      ],
    };
  });
  return <Animated.Text style={[styles.codeBit, style]}>{CODE_BITS[index]}</Animated.Text>;
}

/** 뚜껑 위로 새어 나오는 화면 빛 — 위로 갈수록 넓고 옅게, 화면 내용에 따라 깜빡인다 */
function ScreenLeak({ clk }: { clk: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const k = Math.floor(clk.value * 180);
    return { opacity: 0.6 + rnd(k, 43) * 0.4 };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
      {[0, 1].map(i => {
        const w = 24 + i * 4;
        return (
          <View
            key={i}
            style={[
              styles.leak,
              {
                top: -2 - i * 2.5,
                width: w,
                left: (16 * LAPTOP_P - w) / 2,
                opacity: 0.4 - i * 0.22,
              },
            ]}
          />
        );
      })}
    </Animated.View>
  );
}

/** 머리 앞에 캐릭터 쪽으로 펼친 노트북 — 다다닥 타이핑으로 흔들리고 화면 빛이 얼굴에 비친다 */
function Laptop({ clk, flow }: { clk: SharedValue<number>; flow: SharedValue<number> }) {
  const typing = useAnimatedStyle(() => {
    const k = Math.floor(clk.value * 360);
    return { transform: [{ translateY: k % 2 }, { translateX: rnd(k, 40) > 0.8 ? 0.6 : 0 }] };
  });
  return (
    <Animated.View
      entering={FadeIn.duration(160)}
      exiting={FadeOut.duration(200)}
      style={styles.laptop}
      pointerEvents="none"
    >
      <ScreenLeak clk={clk} />
      {CODE_BITS.map((_, i) => (
        <CodeBit key={i} index={i} flow={flow} />
      ))}
      <Animated.View style={[styles.laptopBody, typing]}>
        {LAPTOP.map((r, y) => (
          <LaptopRow key={y} row={r} y={y} />
        ))}
      </Animated.View>
    </Animated.View>
  );
}

/** 턱 아래에서 비쳐 오르는 화면 빛 */
function ScreenGlow({ clk }: { clk: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const k = Math.floor(clk.value * 180);
    return { opacity: 0.15 + rnd(k, 42) * 0.2 };
  });
  return <Animated.View style={[styles.screenGlow, style]} pointerEvents="none" />;
}

// ── 점검 로그 ────────────────────────────────────────────────────────────────
// 누르면 앱 연결·구동 상태를 훑는 간이 분석 로그가 한 줄씩 찍힌다.

const DIAG_W = 232;
const DIAG_W_WIDE = 290;
const DIAG_STEP = 110;
const DIAG_HOLD = 5500;
const SCREEN_W = Dimensions.get('window').width;
const LEVEL_COLOR: Record<DiagLevel, string> = {
  ok: COLORS.greenBright,
  warn: COLORS.amber,
  err: COLORS.red,
};
const LEVEL_MARK: Record<DiagLevel, string> = { ok: '✓', warn: '!', err: '✗' };
const SPIN = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

/** 오버레이 좌표의 네모 [왼, 위, 오른, 아래] */
type Box = [number, number, number, number];

function DiagPanel({
  lines,
  x,
  y,
  originX,
  covers,
  clk,
  onTap,
  onClose,
}: {
  lines: DiagLine[];
  x: SharedValue<number>;
  y: SharedValue<number>;
  originX: number;
  /** 덮으면 안 되는 자리 */
  covers: Box[];
  clk: SharedValue<number>;
  /** 패널을 누를 때마다 — 자동으로 닫히는 시간을 늦춘다 */
  onTap: () => void;
  onClose: () => void;
}) {
  const [shown, setShown] = useState(0);
  const [explain, setExplain] = useState(false);
  useEffect(() => {
    const id = setInterval(() => {
      setShown(n => {
        if (n > lines.length) clearInterval(id);
        return Math.min(n + 1, lines.length + 1);
      });
    }, DIAG_STEP);
    return () => clearInterval(id);
  }, [lines]);
  const done = shown > lines.length;
  const sum = summarize(lines);
  const issues = lines.filter(l => l.level !== 'ok');
  const width = explain ? DIAG_W_WIDE : DIAG_W;

  const flick = useSharedValue(0);
  const scan = useSharedValue(0);
  const panelH = useSharedValue(0);
  const panelW = useSharedValue(DIAG_W);
  useEffect(() => {
    flick.set(withTiming(1, { duration: 300, easing: Easing.linear }));
    scan.set(withRepeat(withTiming(1, { duration: 700, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(scan);
  }, [flick, scan]);

  // 화면 전환 때도 홀로그램처럼 짧게 지직
  const reflick = () => {
    flick.set(0);
    flick.set(withTiming(1, { duration: 260, easing: Easing.linear }));
  };

  const panelStyle = useAnimatedStyle(() => {
    // 캐릭터 머리 위, 화면 밖으로 나가지 않게 좌우를 맞춘다
    const w = panelW.value;
    let left = x.value + (SPRITE_W - w) / 2;
    const abs = left + originX;
    if (abs < 6) left += 6 - abs;
    else if (abs + w > SCREEN_W - 6) left -= abs + w - (SCREEN_W - 6);
    const top = Math.max(4, y.value - panelH.value - 10);
    // 마을 지도에 걸치면 그 왼쪽으로 비켜선다 (패널은 터치를 받는다)
    for (const c of covers) {
      if (left + w > c[0] && left < c[2] && top + panelH.value > c[1] && top < c[3]) {
        left = c[0] - w - 6;
      }
    }
    let opacity: number;
    let jitter = 0;
    if (flick.value < 1) {
      const k = Math.floor(flick.value * 9);
      const on = rnd(k, 90) > 0.35 || flick.value > 0.8;
      opacity = on ? 0.6 + flick.value * 0.35 : 0.12;
      jitter = on && flick.value < 0.8 ? (rnd(k, 91) - 0.5) * 6 : 0;
    } else {
      const k = Math.floor(clk.value * 180);
      const g = rnd(k, 92) < 0.02;
      opacity = g ? 0.6 : 0.95 + rnd(k, 93) * 0.05;
      jitter = g ? (rnd(k, 94) - 0.5) * 4 : 0;
    }
    return {
      opacity: panelH.value > 0 ? opacity : 0,
      transform: [{ translateX: left + jitter }, { translateY: top }],
    };
  });
  const scanStyle = useAnimatedStyle(() => ({
    opacity: done ? 0 : 0.5,
    transform: [{ translateY: scan.value * panelH.value }],
  }));

  const onPress = () => {
    onTap();
    if (!done) return;
    // 문제가 없으면 닫고, 있으면 요약 ↔ 상세 설명을 오간다
    if (issues.length === 0) return onClose();
    setExplain(e => !e);
    reflick();
  };

  return (
    <Animated.View
      exiting={FadeOut.duration(160)}
      style={[styles.diag, { width }, panelStyle]}
      onLayout={e => {
        panelH.set(e.nativeEvent.layout.height);
        panelW.set(e.nativeEvent.layout.width);
      }}
    >
      <Pressable onPress={onPress} style={styles.diagInner}>
        {explain ? (
          <>
            <View style={styles.diagHead}>
              <Text style={styles.diagCmd}>{'> diag --explain'}</Text>
              <Text style={styles.diagCmd}>{`${issues.length} issue${
                issues.length > 1 ? 's' : ''
              }`}</Text>
            </View>
            {issues.map(l => (
              <View key={l.label} style={styles.diagExplain}>
                <Text style={[styles.diagExplainHead, { color: LEVEL_COLOR[l.level] }]}>
                  {`${LEVEL_MARK[l.level]} ${l.label} · ${l.value}`}
                </Text>
                <Text style={styles.diagExplainText} numberOfLines={4}>
                  {l.detail ?? '상세 정보가 없어요.'}
                </Text>
              </View>
            ))}
            <Text style={styles.diagHint}>▸ 탭: 요약으로</Text>
          </>
        ) : (
          <>
            <View style={styles.diagHead}>
              <Text style={styles.diagCmd}>{'> diag --quick'}</Text>
              <Text style={styles.diagCmd}>{done ? 'done' : SPIN[shown % SPIN.length]}</Text>
            </View>
            {lines.slice(0, shown).map(l => (
              <View key={l.label} style={styles.diagRow}>
                <Text style={styles.diagLabel}>{l.label}</Text>
                <Text numberOfLines={1} style={[styles.diagValue, { color: LEVEL_COLOR[l.level] }]}>
                  {l.value}
                </Text>
                <Text style={[styles.diagMark, { color: LEVEL_COLOR[l.level] }]}>
                  {LEVEL_MARK[l.level]}
                </Text>
              </View>
            ))}
            {done && (
              <View style={[styles.diagFoot, { borderTopColor: LEVEL_COLOR[sum.level] }]}>
                <Text style={[styles.diagSum, { color: LEVEL_COLOR[sum.level] }]}>{sum.text}</Text>
                {issues.length > 0 && <Text style={styles.diagHint}>▸ 탭: 상세 보기</Text>}
              </View>
            )}
          </>
        )}
      </Pressable>
      <Animated.View style={[styles.diagScan, scanStyle]} pointerEvents="none" />
    </Animated.View>
  );
}

/** 끌려가며 흩날리는 식은땀 */
function Sweat({ side, flow }: { side: 1 | -1; flow: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const ph = (flow.value * 1.6 + (side > 0 ? 0 : 0.5)) % 1;
    return {
      opacity: 1 - ph,
      transform: [{ translateX: side * ph * 12 }, { translateY: -6 + ph * ph * 16 }],
    };
  });
  return (
    <Animated.View
      style={[styles.sweat, side > 0 ? { right: -4 } : { left: -4 }, style]}
      pointerEvents="none"
    />
  );
}

// ── 이동 경로 ────────────────────────────────────────────────────────────────

interface TrailPoint {
  x: number;
  y: number;
  t: number;
}

const TRAIL_GAP = 14;

function sampleCurve(c: number[]): TrailPoint[] {
  const at = (v: number) => {
    const u = 1 - v;
    return {
      x: u * u * c[0] + 2 * u * v * c[2] + v * v * c[4] + SPRITE_W / 2,
      y: u * u * c[1] + 2 * u * v * c[3] + v * v * c[5] + SPRITE_H / 2,
    };
  };
  const pts: TrailPoint[] = [];
  let prev = at(0);
  let acc = TRAIL_GAP;
  for (let i = 1; i <= 120; i++) {
    const v = i / 120;
    const cur = at(v);
    acc += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    if (acc >= TRAIL_GAP && v < 0.97) {
      pts.push({ ...cur, t: v });
      acc = 0;
    }
    prev = cur;
  }
  return pts.slice(0, 90);
}

/** 연한 데이터 경로 — 캐릭터가 지나가면 뒤에서부터 사라진다 */
function TrailDot({
  pt,
  index,
  progress,
}: {
  pt: TrailPoint;
  index: number;
  progress: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const passed = progress.value - pt.t;
    return { opacity: passed > 0 ? Math.max(0, 0.45 * (1 - passed * 5)) : 0.45 };
  });
  return (
    <Animated.View
      entering={FadeIn.delay(index * 9).duration(200)}
      style={[styles.trailDot, { left: pt.x - 1, top: pt.y - 1 }, style]}
    />
  );
}

// ── 말풍선 ───────────────────────────────────────────────────────────────────
// 튕기지 않고 홀로그램처럼 지직 켜진다. 내용이 바뀔 때도 짧게 지직이고,
// 패치 진행률처럼 같은 종류의 글이 갱신될 땐 깜빡이지 않고 글자만 바뀐다.

type BubbleKind = 'normal' | 'panic';
const FLICK_MS = 280;

function HoloBubble({
  text,
  kind,
  clk,
}: {
  text: string;
  kind: BubbleKind;
  clk: SharedValue<number>;
}) {
  const flick = useSharedValue(0);
  const prev = useRef<string | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = text;
    if (p != null && p.startsWith('[') && text.startsWith('[')) return;
    flick.set(0);
    flick.set(withTiming(1, { duration: FLICK_MS, easing: Easing.linear }));
  }, [text, flick]);
  const style = useAnimatedStyle(() => {
    if (flick.value < 1) {
      // 켜지는 중: 몇 프레임 끊겼다 붙었다 하며 옆으로 살짝 어긋난다
      const k = Math.floor(flick.value * 9);
      const on = rnd(k, 80) > 0.35 || flick.value > 0.8;
      return {
        opacity: on ? 0.55 + flick.value * 0.4 : 0.12,
        transform: [{ translateX: on && flick.value < 0.8 ? (rnd(k, 81) - 0.5) * 6 : 0 }],
      };
    }
    // 켜진 뒤: 은은하게 떨리다 가끔 한 번 지직
    const k = Math.floor(clk.value * 180);
    const glitch = rnd(k, 82) < 0.025;
    return {
      opacity: glitch ? 0.45 : 0.88 + rnd(k, 83) * 0.1,
      transform: [{ translateX: glitch ? (rnd(k, 84) - 0.5) * 4 : 0 }],
    };
  });
  return (
    <Animated.View
      exiting={FadeOut.duration(120)}
      style={[styles.bubbleSlot, style]}
      pointerEvents="none"
    >
      <View style={[styles.bubble, kind === 'panic' && styles.bubblePanic]}>
        <Text
          numberOfLines={1}
          style={[styles.bubbleText, kind === 'panic' && styles.bubblePanicText]}
        >
          {text}
        </Text>
        <View style={styles.bubbleScan} />
      </View>
    </Animated.View>
  );
}

// ── 순간이동 (데이터 전송) ───────────────────────────────────────────────────
// 몸이 세로 빛줄기로 분해되고, 패킷들이 목적지로 쏘아진 뒤 그 자리에서 다시 조립된다.

interface Transfer {
  key: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const PACKETS = 8;
const PACKET_MS = 380;
const PACKET_GAP = 40;
/** 마지막 패킷이 도착하기까지 */
const TRANSFER_MS = PACKET_MS + PACKET_GAP * (PACKETS - 1);

function PacketDot({ tr, i }: { tr: Transfer; i: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(
      withDelay(
        i * PACKET_GAP,
        withTiming(1, { duration: PACKET_MS, easing: Easing.inOut(Easing.cubic) }),
      ),
    );
  }, [t, i]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value > 0 && t.value < 1 ? 1 : 0,
    transform: [
      { translateX: (tr.x1 - tr.x0) * t.value },
      { translateY: (tr.y1 - tr.y0) * t.value },
      // 빠르게 날아가는 구간에선 길게 늘어진다
      { scaleX: 1 + Math.sin(Math.PI * t.value) * 1.5 },
    ],
  }));
  const big = i % 3 === 0;
  return (
    <Animated.View
      style={[
        styles.packet,
        big && styles.packetBig,
        { left: tr.x0 - (big ? 3 : 2), top: tr.y0 - (big ? 3 : 2) + ((i % 3) - 1) * 4 },
        { backgroundColor: i % 2 ? COLORS.cyan : COLORS.greenBright },
        style,
      ]}
    />
  );
}

/** 출발점과 도착점을 잇는 전송 링크 — 번쩍 그어졌다가 사라진다 */
function TransferLink({ tr }: { tr: Transfer }) {
  const o = useSharedValue(0);
  useEffect(() => {
    o.set(
      withSequence(
        withTiming(0.55, { duration: 80 }),
        withDelay(TRANSFER_MS - 160, withTiming(0, { duration: 260 })),
      ),
    );
  }, [o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  const len = Math.hypot(tr.x1 - tr.x0, tr.y1 - tr.y0);
  const angle = Math.atan2(tr.y1 - tr.y0, tr.x1 - tr.x0);
  return (
    <Animated.View
      style={[
        styles.link,
        {
          width: len,
          left: (tr.x0 + tr.x1) / 2 - len / 2,
          top: (tr.y0 + tr.y1) / 2,
          transform: [{ rotate: `${angle}rad` }],
        },
        style,
      ]}
    />
  );
}

/** 양 끝에서 퍼지는 접속 링 */
function PortRing({ x, y, delay }: { x: number; y: number; delay: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(delay, withTiming(1, { duration: 520, easing: Easing.out(Easing.quad) })));
  }, [t, delay]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value > 0 ? (1 - t.value) * 0.9 : 0,
    transform: [{ scaleX: 0.3 + t.value * 1.4 }, { scaleY: 0.15 + t.value * 0.5 }],
  }));
  return <Animated.View style={[styles.port, { left: x - 30, top: y - 30 }, style]} />;
}

/** 접속 링이 다 퍼졌을 때 닿는 거리 */
const RING_REACH = 50;
const PACKET_REACH = 10;

const near = (px0: number, py0: number, b: Box, pad: number) =>
  px0 > b[0] - pad && px0 < b[2] + pad && py0 > b[1] - pad && py0 < b[3] + pad;

/** 전송 경로가 그 자리를 지나가는지 */
function crosses(tr: Transfer, b: Box) {
  const steps = Math.ceil(Math.hypot(tr.x1 - tr.x0, tr.y1 - tr.y0) / PACKET_REACH) + 1;
  for (let i = 0; i <= steps; i++) {
    const v = i / steps;
    const cx = tr.x0 + (tr.x1 - tr.x0) * v;
    const cy = tr.y0 + (tr.y1 - tr.y0) * v;
    if (near(cx, cy, b, PACKET_REACH)) return true;
  }
  return false;
}

/** 가려진 칸(covers)에 걸치는 조각은 그리지 않는다 */
function TransferFx({ tr, covers }: { tr: Transfer; covers: Box[] }) {
  const path = !covers.some(b => crosses(tr, b));
  const from = !covers.some(b => near(tr.x0, tr.y0, b, RING_REACH));
  const to = !covers.some(b => near(tr.x1, tr.y1, b, RING_REACH));
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {path && <TransferLink tr={tr} />}
      {from && <PortRing x={tr.x0} y={tr.y0} delay={0} />}
      {to && <PortRing x={tr.x1} y={tr.y1} delay={TRANSFER_MS - 120} />}
      {path && Array.from({ length: PACKETS }, (_, i) => <PacketDot key={i} tr={tr} i={i} />)}
    </View>
  );
}

// ── 행동 ─────────────────────────────────────────────────────────────────────

type Mode = 'idle' | 'move' | 'rest' | 'talk' | 'fix' | 'held';

const MUTTER = ['>_', 'sudo…', 'git push?', '0x1F', 'lgtm', '200 OK', '♪', 'brb'];
const TRAVEL_TALK = ['ping…', 'cd ..', 'ssh →', '>>'];
const SEND_TALK = ['scp →', 'upload…', 'tx ▶', 'sync…'];
const RECV_TALK = ['rx ✓', '200 OK', 'ack', 'synced'];
/** 다른 섹션으로 갈 때 순간이동할 확률 */
const TELEPORT_CHANCE = 0.4;
const SLEEPY = ['zZ', 'idle…', '…'];
const FIX_START = ['hotfix!', 'on it', 'debug…', '패치 간다'];
const GRAB_TALK = ['!?', '?!?!', 'ERR!!', '으앗', '내려줘!', 'SIGSEGV?!'];
const DROP_TALK = ['휴…', 'phew', '>_<', '…살았다'];

/** 모드별 투사 빔 세기 */
const BEAM: Record<Mode, number> = { idle: 0.7, move: 0.9, rest: 0.4, talk: 0.7, fix: 1, held: 0 };
/** 모드별 눈빛 세기 — 쉴 땐 흐릿하게, 패치·당황할 땐 또렷하게 */
const EYE: Record<Mode, number> = { idle: 1, move: 1, rest: 0.45, talk: 1, fix: 1, held: 1 };
/** 모드별 글리치 빈도 (프레임당 확률) */
const GLITCH: Record<Mode, number> = {
  idle: 0.05,
  move: 0.07,
  rest: 0.03,
  talk: 0.15,
  fix: 0.08,
  held: 0.45,
};

// ── 할 일 우선순위 ───────────────────────────────────────────────────────────
// 하던 일(패치·크로스 매치·장난)은 끝까지 하고, 그 사이 들어온 일은 우선순위대로 줄 세워 이어서 한다.
// 돌아다니기·쉬기 같은 일상 행동은 언제든 끊고 할 일을 먼저 한다.
type TaskKind = 'prankOut' | 'prankFix' | 'cross' | 'fix';
const PRIO: Record<TaskKind, number> = { prankOut: 0, prankFix: 1, cross: 2, fix: 3 };
/** 더블 탭 판정 간격 */
const DOUBLE_TAP_MS = 280;
const PLOT_TALK = ['hmm…', 'exploit 탐색…', 'plan.exe', '흐흐…', 'scanning jin…'];
const BUSY_TALK = ['잠깐만!', 'busy…', '하던 거 마저'];
/** 장난을 다 수습했을 때 — 무작위 */
const DONE_TALK = [
  'restored ✓',
  'rollback 완료 ✓',
  'git revert 성공',
  'hotfix 배포 끝',
  'exit 0 ✓',
  'bug squashed 🐛✗',
  '정상화 100%',
  '다음엔 방화벽 친다',
  '로그 다 따놨어 jin',
  'diff 깨끗 ✓',
  '백신 검사: 이상 무',
  'uptime 복구 ✓',
  '흥, 5분 컷',
  '보안 패치 적용 완료',
];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

interface Origin {
  x: number;
  y: number;
}

/** 가려진 칸 둘레에 두는 여유 — 노트북·글리치와 투사 빔·머리 위 말풍선까지 */
const COVER_PAD = 16;
const COVER_BUBBLE = 40;

/** 섹션 하단에서 떠 있을 높이와 좌우 범위 (오버레이 좌표) */
function groundOf(r: SectionRect, o: Origin) {
  return {
    y: r.y - o.y + r.h - SPRITE_H - BEAM_H - 8,
    minX: r.x - o.x + 12,
    maxX: r.x - o.x + r.w - SPRITE_W - 12,
  };
}

function progressText(p: number) {
  const n = Math.round(p * 5);
  return `[${'■'.repeat(n)}${'□'.repeat(5 - n)}] ${Math.round(p * 100)}%`;
}

/**
 * 대시보드 전체에 하나만 있는 홀로그램 후드 캐릭터.
 * 섹션 하단을 떠다니며 코드를 중얼거리고, 신호가 오염된(오래 비워 둔) 섹션으로 날아가
 * 노트북을 펼쳐 다다닥 패치한다.
 * 누르면 앱 연결·구동 상태를 점검하는 분석 로그를 띄우고, 잡아 끌면 지지직 당황한다.
 */
function HoloCritter({ hidden = false }: { hidden?: boolean }) {
  const rootRef = useRef<View>(null);
  const originRef = useRef<Origin | null>(null);
  const [ready, setReady] = useState(false);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [covers, setCovers] = useState<SectionRect[]>(blockedRects);
  useEffect(() => onBlockChange(() => setCovers(blockedRects())), []);
  const [mode, setMode] = useState<Mode>('idle');
  const [bubble, setBubble] = useState<string | null>(null);
  const [diag, setDiag] = useState<{
    key: number;
    lines: DiagLine[];
    ox: number;
  } | null>(null);
  const modeRef = useRef<Mode>('idle');
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  const hiddenRef = useRef(hidden);
  useEffect(() => {
    hiddenRef.current = hidden;
  }, [hidden]);
  const diagRef = useRef<() => void>(() => {});
  const closeDiagRef = useRef<() => void>(() => {});
  const extendDiagRef = useRef<() => void>(() => {});
  const grabRef = useRef<() => void>(() => {});
  const dragRef = useRef<(dx: number, dy: number, vx: number) => void>(() => {});
  const dropRef = useRef<() => void>(() => {});
  const prankRef = useRef<() => void>(() => {});
  /** 장난치러 가서 자리에 없는 동안은 터치를 받지 않는다 */
  const goneRef = useRef(false);

  const x = useSharedValue(-100);
  const y = useSharedValue(-100);
  const bob = useSharedValue(0);
  const tips = useSharedValue(0);
  const rot = useSharedValue(0);
  const lean = useSharedValue(0);
  const sink = useSharedValue(0);
  const face = useSharedValue(1);
  const lookX = useSharedValue(0);
  const lookDown = useSharedValue(0);
  const eye = useSharedValue(1);
  const eyeBlink = useSharedValue(0);
  const warp = useSharedValue(0);
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const beam = useSharedValue(0.7);
  const glitch = useSharedValue(0.05);
  const flow = useSharedValue(0);
  const clk = useSharedValue(0);
  const curve = useSharedValue([0, 0, 0, 0, 0, 0]);
  const tp = useSharedValue(0);
  const onCurve = useSharedValue(0);
  const [trail, setTrail] = useState<{ key: number; pts: TrailPoint[] } | null>(null);

  useAnimatedReaction(
    () => tp.value,
    v => {
      if (!onCurve.value) return;
      const c = curve.value;
      const u = 1 - v;
      x.set(u * u * c[0] + 2 * u * v * c[2] + v * v * c[4]);
      y.set(u * u * c[1] + 2 * u * v * c[3] + v * v * c[5]);
    },
  );

  // 둥실거림·끈 살랑임·홀로그램 클럭은 항상 UI 스레드에서 반복
  useEffect(() => {
    startAmbient(
      bob,
      withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
    startAmbient(
      tips,
      withRepeat(withTiming(1, { duration: 520, easing: Easing.linear }), -1, true),
    );
    startAmbient(
      flow,
      withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1, false),
    );
    startAmbient(
      clk,
      withRepeat(withTiming(1, { duration: 6000, easing: Easing.linear }), -1, false),
    );
    return () => [bob, tips, flow, clk].forEach(cancelAnimation);
  }, [bob, tips, flow, clk]);

  useEffect(() => {
    beam.set(withTiming(BEAM[mode], { duration: 260 }));
    glitch.set(GLITCH[mode]);
    eye.set(withTiming(EYE[mode], { duration: 300 }));
    lookDown.set(withTiming(mode === 'fix' ? 1 : 0, { duration: 300 }));
  }, [mode, beam, glitch, eye, lookDown]);

  // 가끔 눈 깜빡임
  useEffect(() => {
    let id: ReturnType<typeof setTimeout>;
    const loop = () => {
      id = setTimeout(() => {
        eyeBlink.set(
          withSequence(withTiming(1, { duration: 70 }), withTiming(0, { duration: 110 })),
        );
        loop();
      }, rand(2800, 6000));
    };
    loop();
    return () => clearTimeout(id);
  }, [eyeBlink]);

  const measureRoot = () => {
    rootRef.current?.measureInWindow((ox, oy) => {
      originRef.current = { x: ox, y: oy };
      setOrigin(o => (o && o.x === ox && o.y === oy ? o : { x: ox, y: oy }));
      setReady(true);
    });
  };

  // ── 터치하면 점검 로그 — 하던 일은 그대로, 눈으로 훑으며 상태를 찍는다 ────
  useEffect(() => {
    let scanEnd: ReturnType<typeof setTimeout> | null = null;
    let off: ReturnType<typeof setTimeout> | null = null;
    const clear = () => {
      if (scanEnd) clearTimeout(scanEnd);
      if (off) clearTimeout(off);
      cancelAnimation(lookX);
      lookX.set(withTiming(0, { duration: 200 }));
    };
    diagRef.current = () => {
      if (modeRef.current === 'held') return;
      clear();
      const lines = runDiagnostics();
      setDiag({ key: Date.now(), lines, ox: originRef.current?.x ?? 0 });
      glitch.set(0.3);
      setTimeout(() => glitch.set(GLITCH[modeRef.current]), 260);
      lookX.set(
        withRepeat(
          withSequence(withTiming(-1, { duration: 220 }), withTiming(1, { duration: 220 })),
          -1,
          true,
        ),
      );
      const scanMs = (lines.length + 1) * DIAG_STEP;
      scanEnd = setTimeout(() => {
        cancelAnimation(lookX);
        lookX.set(withTiming(0, { duration: 200 }));
      }, scanMs);
      off = setTimeout(() => setDiag(null), scanMs + DIAG_HOLD);
    };
    // 패널을 읽는 동안은 닫히지 않게 — 누를 때마다 다시 넉넉히
    extendDiagRef.current = () => {
      if (off) clearTimeout(off);
      off = setTimeout(() => setDiag(null), DIAG_HOLD + 6000);
    };
    closeDiagRef.current = () => {
      clear();
      setDiag(null);
    };
    return clear;
  }, [glitch, lookX]);

  // ── 행동 루프 ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!ready) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let ticker: ReturnType<typeof setInterval> | null = null;
    let section: number | null = null;
    let pos = { x: 0, y: 0 };

    const later = (fn: () => void, ms: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(fn, ms);
    };
    const stopTicker = () => {
      if (ticker) clearInterval(ticker);
      ticker = null;
    };
    const sections = () => Array.from(sectionRects.entries());
    const groundFor = (id: number | null) => {
      const r = id != null ? sectionRects.get(id) : undefined;
      return r && originRef.current ? groundOf(r, originRef.current) : null;
    };
    const corrupted = (id: number) => corruptionLevel(id) > 0;

    const moveTo = (tx: number, ty: number, dur: number, after: () => void) => {
      face.set(tx < pos.x ? -1 : 1);
      lean.set(withTiming(tx < pos.x ? -8 : 8, { duration: 250 }));
      // 천천히 걷는 동작이라 장식 루프와 같은 프레임에 묶는다 (비행·순간이동은 전체 주사율)
      startAmbient(x, withTiming(tx, { duration: dur, easing: Easing.inOut(Easing.quad) }));
      startAmbient(y, withTiming(ty, { duration: dur, easing: Easing.inOut(Easing.cubic) }));
      later(() => {
        pos = { x: tx, y: ty };
        settleSpring(lean, 0, 8);
        after();
      }, dur);
    };

    const stopTravel = () => {
      onCurve.set(0);
      cancelAnimation(tp);
      setTrail(null);
      cancelAnimation(warp);
      warp.set(withTiming(0, { duration: 120 }));
      setTransfer(null);
    };

    // 데이터 전송처럼: 분해 → 패킷 전송 → 도착지에서 재조립
    const teleportTo = (tx: number, ty: number, after: () => void) => {
      const o = { x: SPRITE_W / 2, y: SPRITE_H / 2 };
      face.set(tx < pos.x ? -1 : 1);
      setBubble(pick(SEND_TALK));
      glitch.set(0.6);
      warp.set(withTiming(1, { duration: 420, easing: Easing.in(Easing.quad) }));
      later(() => {
        setBubble(null);
        setTransfer({
          key: Date.now(),
          x0: pos.x + o.x,
          y0: pos.y + o.y,
          x1: tx + o.x,
          y1: ty + o.y,
        });
        x.set(tx);
        y.set(ty);
        pos = { x: tx, y: ty };
        later(() => {
          warp.set(withTiming(0, { duration: 480, easing: Easing.out(Easing.quad) }));
          later(() => {
            setTransfer(null);
            glitch.set(GLITCH.move);
            setBubble(pick(RECV_TALK));
            later(after, 700);
          }, 480);
        }, TRANSFER_MS - 60);
      }, 440);
    };
    const travelTo = (tx: number, ty: number, dur: number, after: () => void) => {
      const x0 = pos.x;
      const y0 = pos.y;
      const lift = Math.min(150, 50 + Math.abs(tx - x0) * 0.15);
      const c = [x0, y0, (x0 + tx) / 2, Math.min(y0, ty) - lift, tx, ty];
      curve.set(c);
      tp.set(0);
      setTrail({ key: Date.now(), pts: sampleCurve(c) });
      face.set(tx < x0 ? -1 : 1);
      later(() => {
        lean.set(withTiming(tx < x0 ? -10 : 10, { duration: 250 }));
        onCurve.set(1);
        // 출발할 때 지직 — 데이터로 쏘아 보내지는 느낌
        glitch.set(0.4);
        setTimeout(() => glitch.set(GLITCH.move), 260);
        tp.set(withTiming(1, { duration: dur, easing: Easing.inOut(Easing.cubic) }));
        later(() => {
          onCurve.set(0);
          pos = { x: tx, y: ty };
          settleSpring(lean, 0, 8);
          setTrail(null);
          after();
        }, dur + 30);
      }, 650);
    };

    // ── 할 일 큐 ────────────────────────────────────────────────────────────
    let busy: TaskKind | null = null;
    const queue: TaskKind[] = [];
    let held = false;
    let grabStart = { x: 0, y: 0 };
    // 아래에서 채운다 (함수끼리 서로 부르기 때문)
    const runners = {} as Record<TaskKind, () => void>;

    /** 일상 행동을 끊고 지금 자리에서 멈춘다 */
    const halt = () => {
      closeDiagRef.current();
      stopTravel();
      stopTicker();
      if (timer) clearTimeout(timer);
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(rot);
      settleSpring(rot, 0, 10);
      settleSpring(sink, 0, 10);
      settleSpring(lean, 0, 8);
      pos = { x: x.get(), y: y.get() };
    };

    const start = (k: TaskKind) => {
      busy = k;
      if (k !== 'fix') halt();
      runners[k]();
    };

    /** 할 일을 맡긴다 — 바쁘면 우선순위대로 줄 선다 */
    const request = (k: TaskKind) => {
      if (busy === k || queue.includes(k)) return;
      if (busy || held) {
        queue.push(k);
        queue.sort((a, b) => PRIO[a] - PRIO[b]);
        return;
      }
      start(k);
    };

    const settle = (ms: [number, number] = [500, 1500]) => {
      busy = null;
      setBubble(null);
      setMode('idle');
      // 밀린 일이 있으면 바로 이어서
      const queued = held ? undefined : queue.shift();
      if (queued) return later(() => start(queued), 350);
      later(next, rand(ms[0], ms[1]));
    };

    // 노트북을 펼쳐 다다닥 패치
    const fix = () => {
      if (section == null || !corrupted(section)) return settle();
      busy = 'fix';
      const level = corruptionLevel(section);
      const dur = Math.round(3500 + level * 3000);
      const started = Date.now();
      setMode('fix');
      settleSpring(sink, 1, 14);
      setBubble(pick(FIX_START));
      repairSection(section, dur);
      stopTicker();
      ticker = setInterval(() => {
        const p = Math.min(1, (Date.now() - started) / dur);
        setBubble(progressText(p));
      }, 300);
      later(() => {
        stopTicker();
        settleSpring(sink, 0, 10);
        setBubble('PATCHED ✓');
        later(() => settle([800, 1600]), 1400);
      }, dur);
    };

    const next = () => {
      if (busy || held) return;
      const list = sections();
      if (list.length === 0) return later(next, 2000);
      let g = groundFor(section);
      if (!g) {
        const [id] = pick(list);
        section = id;
        g = groundFor(id)!;
        pos = { x: rand(g.minX, g.maxX), y: g.y };
        x.set(pos.x);
        y.set(pos.y);
      }
      if (section != null) {
        if (corrupted(section)) return fix();
        markVisited(section);
      }
      const r = Math.random();

      // 오염된 섹션이 있으면 그쪽으로 더 자주 날아간다 (심할수록 우선)
      const others = list.filter(([k]) => k !== section);
      const bad = others
        .filter(([k]) => corrupted(k))
        .sort((a, b) => corruptionLevel(b[0]) - corruptionLevel(a[0]));
      if (others.length > 0 && (r < 0.2 || (bad.length > 0 && r < 0.45))) {
        const [id] = bad.length > 0 && Math.random() < 0.75 ? bad[0] : pick(others);
        const tg = groundFor(id)!;
        const tx = rand(tg.minX, tg.maxX);
        const dist = Math.hypot(tx - pos.x, tg.y - pos.y);
        section = id;
        setMode('move');
        const arrive = () => (corrupted(id) ? fix() : settle());
        if (Math.random() < TELEPORT_CHANCE) {
          teleportTo(tx, tg.y, arrive);
        } else {
          setBubble(bad.length > 0 ? '!' : Math.random() < 0.6 ? pick(TRAVEL_TALK) : null);
          travelTo(tx, tg.y, Math.min(4500, Math.max(1300, (dist / 170) * 1000)), arrive);
        }
      } else if (r < 0.55) {
        const tx = rand(g.minX, g.maxX);
        setMode('move');
        setBubble(Math.random() < 0.15 ? pick(MUTTER) : null);
        moveTo(tx, g.y, Math.max(500, (Math.abs(tx - pos.x) / 45) * 1000), () =>
          settle([400, 1400]),
        );
      } else if (r < 0.75) {
        setMode('rest');
        settleSpring(sink, 1, 14);
        setBubble(Math.random() < 0.5 ? pick(SLEEPY) : null);
        later(() => {
          settleSpring(sink, 0, 10);
          settle();
        }, rand(3500, 8000));
      } else {
        setMode('talk');
        setBubble(pick(MUTTER));
        rot.set(
          withSequence(
            withTiming(-8, { duration: 90 }),
            withTiming(8, { duration: 120 }),
            withTiming(-4, { duration: 100 }),
            withTiming(0, { duration: 100 }),
          ),
        );
        later(() => settle([600, 1800]), rand(1800, 2800));
      }
    };

    // ── 크로스 매치 링크: 라이브 링크로 가서 jin 의 펫을 맞이한다 ─────────────
    const GUEST_GAP = 74;

    const summon = () => {
      const g = groundFor(LIVE_LINK_SECTION);
      // 기다리는 사이 연출이 끝났으면(시간 초과) 다음 일로
      if (useCrossLinkStore.getState().phase !== 'summon') return settle();
      // 마을 탭이 아직 그 칸을 가리고 있으면 첫 탭으로 돌아올 때까지 기다린다
      if (isSectionBlocked(LIVE_LINK_SECTION)) return later(summon, 200);
      // 마을 전체 화면에서 숨은 거라면 화면이 곧 돌아오므로, 접지 말고 잠깐 뒤에 간다
      if (hiddenRef.current && !useMediaStore.getState().expanded) return later(summon, 500);
      if (!g || hiddenRef.current) {
        useCrossLinkStore.getState().abort();
        return settle();
      }

      // 내 자리는 왼쪽, 손님 자리는 오른쪽 옆
      let hx = g.minX + (g.maxX - g.minX) * 0.28;
      let gx = hx + GUEST_GAP;
      if (gx > g.maxX) {
        gx = g.maxX;
        hx = Math.max(g.minX, gx - GUEST_GAP);
      }
      const arrive = () => {
        face.set(1);
        setMode('talk');
        setBubble('rx: jin.pet…');
        lookX.set(withTiming(0.7, { duration: 300 }));
        useCrossLinkStore.getState().hostReady({ x: hx, y: g.y }, { x: gx, y: g.y });
      };
      setMode('move');
      if (section === LIVE_LINK_SECTION && Math.abs(hx - pos.x) < 160) {
        setBubble('link req!');
        moveTo(hx, g.y, Math.max(400, (Math.abs(hx - pos.x) / 90) * 1000), arrive);
      } else {
        section = LIVE_LINK_SECTION;
        teleportTo(hx, g.y, arrive);
      }
    };

    const unsubCross = useCrossLinkStore.subscribe((st, prev) => {
      if (st.phase === 'summon' && (prev.phase !== 'summon' || prev.key !== st.key)) {
        request('cross');
        return;
      }
      if (busy !== 'cross') return;
      if (st.line !== prev.line) {
        if (st.line?.who === 'host') {
          setBubble(st.line.text);
          rot.set(
            withSequence(
              withTiming(-6, { duration: 90 }),
              withTiming(6, { duration: 120 }),
              withTiming(0, { duration: 100 }),
            ),
          );
        } else {
          setBubble(null);
        }
      }
      if (st.phase === 'leave' && prev.phase !== 'leave') {
        setBubble('ack ✓');
      }
      if (st.phase === 'idle') {
        markVisited(LIVE_LINK_SECTION);
        lookX.set(withTiming(0, { duration: 300 }));
        settle([900, 1600]);
      }
    });

    // ── 장난 원정: 상대 대시보드로 전송돼 갔다가 돌아온다 ─────────────────────
    const prank = () => usePrankStore.getState();
    let plotTicker: ReturnType<typeof setInterval> | null = null;
    const stopPlot = () => {
      if (plotTicker) clearInterval(plotTicker);
      plotTicker = null;
    };

    // 화면 오른쪽 끝 너머 — 스프라이트가 완전히 사라지는 곳
    const offX = () => SCREEN_W - (originRef.current?.x ?? 0) + 24;
    let home = { x: 0, y: 0 };

    /** 섹션 이동 때와 같은 전송 순간이동으로 화면 밖까지 건너간다 */
    const depart = () => {
      const plan = prank().out.plan;
      stopPlot();
      cancelAnimation(lookX);
      lookX.set(withTiming(0, { duration: 150 }));
      home = { ...pos };
      face.set(1);
      setMode('move');
      setBubble(plan?.prankLines[0] ?? 'hehe');
      later(() => {
        teleportTo(offX(), pos.y, () => {
          setBubble(null);
          glitch.set(GLITCH.idle);
          goneRef.current = true;
          prank().departed();
        });
      }, 900);
    };

    /** 화면 밖에서 전송돼 제자리로 돌아온다 */
    const comeBack = () => {
      const plan = prank().out.plan;
      pos = { x: offX(), y: home.y };
      x.set(pos.x);
      y.set(pos.y);
      goneRef.current = false;
      setMode('move');
      teleportTo(home.x, home.y, () => {
        face.set(1);
        setMode('talk');
        prank().returned();
        // 낄낄대며 자랑
        setBubble(plan?.brag ?? 'mission complete');
        rot.set(
          withRepeat(
            withSequence(withTiming(-7, { duration: 110 }), withTiming(7, { duration: 110 })),
            6,
            true,
          ),
        );
        later(() => {
          setBubble(plan?.prankLines[1] ?? 'ㅋㅋ');
          later(() => {
            cancelAnimation(rot);
            settleSpring(rot, 0, 10);
            settle([1200, 2000]);
          }, 2200);
        }, 4200);
      });
    };

    runners.prankOut = () => {
      const ph = prank().out.phase;
      if (ph === 'plotting') {
        // 노트북 대신 머리를 굴리며 작전 구상 — 장난이 정해지면 바로 출발
        setMode('talk');
        setBubble(pick(PLOT_TALK));
        lookX.set(
          withRepeat(
            withSequence(withTiming(-1, { duration: 260 }), withTiming(1, { duration: 260 })),
            -1,
            true,
          ),
        );
        stopPlot();
        plotTicker = setInterval(() => setBubble(pick(PLOT_TALK)), 1100);
      } else if (ph === 'leaving') {
        depart();
      } else {
        settle();
      }
    };

    runners.prankFix = () => {
      const st = prank().inc;
      const plan = st.plan;
      if (!plan || (st.phase !== 'pranked' && st.phase !== 'leave')) return settle();
      // 가려진 칸의 장난은 연출 없이 거둔다
      if (isSectionBlocked(plan.section)) {
        if (prank().startFix()) prank().fixDone();
        return settle();
      }
      const g = groundFor(plan.section);
      const fixHere = () => {
        const ms = prank().startFix();
        if (!ms) return settle();
        const started = Date.now();
        setMode('fix');
        settleSpring(sink, 1, 14);
        setBubble(plan.victimLines[0] ?? '?!');
        let n = 0;
        stopTicker();
        ticker = setInterval(() => {
          n += 1;
          const p = Math.min(1, (Date.now() - started) / ms);
          const vl = plan.victimLines[Math.floor(n / 3) % plan.victimLines.length];
          setBubble(n % 3 === 1 ? vl : `${plan.fixAction} ${Math.round(p * 100)}%`);
        }, 700);
        later(() => {
          stopTicker();
          prank().fixDone();
          settleSpring(sink, 0, 10);
          setBubble(pick(DONE_TALK));
          later(() => settle([800, 1600]), 1800);
        }, ms);
      };
      if (!g) return fixHere();
      // 장난 친 섹션으로 허겁지겁
      setMode('move');
      setBubble('!?!?');
      const tx = clamp(g.minX + (g.maxX - g.minX) * 0.3, g.minX, g.maxX);
      if (section === plan.section) {
        moveTo(tx, g.y, Math.max(400, (Math.abs(tx - pos.x) / 160) * 1000), fixHere);
      } else {
        section = plan.section;
        teleportTo(tx, g.y, fixHere);
      }
    };
    runners.cross = summon;
    runners.fix = fix;

    const unsubPrank = usePrankStore.subscribe((st, prev) => {
      const o = st.out.phase;
      if (o !== prev.out.phase) {
        if (o === 'plotting') request('prankOut');
        if (busy === 'prankOut') {
          if (o === 'leaving') depart();
          if (o === 'returning') comeBack();
          if (o === 'idle' && prev.out.phase === 'plotting') settle();
        }
      }
      const i = st.inc.phase;
      if (i !== prev.inc.phase) {
        // 누가 왔다! — 한가할 땐 그쪽을 쳐다본다
        if (i === 'arrive' && !busy && !held) {
          setBubble('…?');
          lookX.set(withSequence(withTiming(1, { duration: 200 }), withDelay(1500, withTiming(0))));
        }
        if (i === 'pranked') request('prankFix');
      }
    });

    // ── 마을 탭이 보이면 그 칸에서 바로 나온다 ──────────────────────────────
    const evacuate = () => {
      // 잡고 있는 중이면 놓을 때 가려지지 않은 칸을 고른다
      if (section == null || !isSectionBlocked(section) || held) return;
      closeDiagRef.current();
      const list = sections();
      const id = list.length ? pick(list)[0] : null;
      const g = groundFor(id);
      const spot = g ? { x: rand(g.minX, g.maxX), y: g.y } : null;
      const jump = () => {
        section = id;
        if (!spot) return;
        pos = spot;
        x.set(spot.x);
        y.set(spot.y);
      };

      if (busy === 'prankOut') {
        // 장난 원정은 끊지 않고, 돌아올 자리만 옮긴다
        if (!spot) return;
        home = spot;
        const ph = prank().out.phase;
        if (ph === 'leaving' || ph === 'away') {
          section = id;
          return;
        }
        if (ph === 'returning') {
          stopTravel();
          section = id;
          return comeBack();
        }
        return jump();
      }
      const fixing = busy === 'prankFix';
      halt();
      jump();
      // 크로스 매치는 연출이 접히면서 구독 쪽에서 마무리한다
      if (busy === 'cross') return;
      if (fixing) {
        // 가는 중이면 아직 수습 전이라 fixDone 만으론 남는다 (이미 수습 중이면 startFix 는 0)
        const target = prank().inc.plan?.section;
        if (target != null && isSectionBlocked(target)) prank().startFix();
        prank().fixDone();
      }
      settle();
    };
    const unsubBlock = onBlockChange(evacuate);

    // ── 잡아서 옮기기 ────────────────────────────────────────────────────────

    grabRef.current = () => {
      if (held) return;
      if (busy) {
        setBubble(pick(BUSY_TALK));
        return;
      }
      held = true;
      closeDiagRef.current();
      stopTravel();
      stopTicker();
      if (timer) clearTimeout(timer);
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(rot);
      sink.set(withTiming(0, { duration: 80 }));
      pos = { x: x.get(), y: y.get() };
      grabStart = { ...pos };
      setMode('held');
      setBubble(pick(GRAB_TALK));
      // 바들바들
      rot.set(
        withRepeat(
          withSequence(withTiming(-6, { duration: 60 }), withTiming(6, { duration: 60 })),
          -1,
          true,
        ),
      );
      ticker = setInterval(() => setBubble(pick(GRAB_TALK)), 750);
    };

    dragRef.current = (dx, dy, vx) => {
      if (!held) return;
      x.set(grabStart.x + dx);
      y.set(grabStart.y + dy);
      lean.set(withSpring(clamp(-vx * 14, -28, 28), { damping: 9 }));
      if (Math.abs(vx) > 0.05) face.set(vx < 0 ? -1 : 1);
    };

    dropRef.current = () => {
      if (!held) return;
      held = false;
      stopTicker();
      cancelAnimation(rot);
      settleSpring(rot, 0, 10);
      settleSpring(lean, 0, 8);
      pos = { x: x.get(), y: y.get() };
      const o = originRef.current;
      const cx = pos.x + SPRITE_W / 2 + (o?.x ?? 0);
      const cy = pos.y + SPRITE_H / 2 + (o?.y ?? 0);
      let target: number | null = null;
      let best = Infinity;
      for (const [id, r] of sectionRects) {
        if (cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h) {
          target = id;
          break;
        }
        const d = Math.hypot(cx - (r.x + r.w / 2), cy - (r.y + r.h / 2));
        if (d < best) {
          best = d;
          target = id;
        }
      }
      const g = groundFor(target);
      if (target == null || !g) return settle();
      section = target;
      const tx = clamp(pos.x, g.minX, g.maxX);
      const dur = clamp(Math.abs(g.y - pos.y) * 2.2, 280, 900);
      setMode('move');
      setBubble(null);
      x.set(withTiming(tx, { duration: 300, easing: Easing.out(Easing.quad) }));
      y.set(withTiming(g.y, { duration: dur, easing: Easing.out(Easing.back(1.6)) }));
      later(() => {
        pos = { x: tx, y: g.y };
        if (queue.length) return settle();
        if (corrupted(target)) return fix();
        setBubble(pick(DROP_TALK));
        later(() => settle([600, 1400]), 1200);
      }, dur);
    };

    // ── 더블 탭 → 장난치러 출발 ───────────────────────────────────────────────
    prankRef.current = () => {
      if (held) return;
      const ps = prank();
      if (ps.out.phase !== 'idle') {
        if (!busy) setBubble('이미 작전 중');
        return;
      }
      const left = ps.cooldownUntil - Date.now();
      if (left > 0) {
        if (!busy) setBubble(`cooldown ${Math.ceil(left / 1000)}s`);
        return;
      }
      // 스토어가 plotting 으로 바뀌면 구독에서 prankOut 을 맡긴다
      ps.request();
    };

    if (useCrossLinkStore.getState().phase === 'summon') request('cross');
    else later(next, 2200);
    return () => {
      if (timer) clearTimeout(timer);
      stopTicker();
      stopPlot();
      unsubBlock();
      unsubCross();
      unsubPrank();
    };
  }, [ready, x, y, rot, lean, sink, face, curve, tp, onCurve, glitch, warp, lookX]);

  // 살짝 탭 → 보호막, 끌면 → 잡아서 옮기기
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() => {
    let grabbed = false;
    let lastTap = 0;
    let single: ReturnType<typeof setTimeout> | null = null;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        grabbed = false;
      },
      onPanResponderMove: (_, g) => {
        if (goneRef.current) return;
        if (!grabbed && Math.abs(g.dx) + Math.abs(g.dy) > 8) {
          grabbed = true;
          grabRef.current();
        }
        if (grabbed) dragRef.current(g.dx, g.dy, g.vx);
      },
      onPanResponderRelease: () => {
        if (goneRef.current) return;
        if (grabbed) {
          dropRef.current();
        } else if (Date.now() - lastTap < DOUBLE_TAP_MS) {
          // 두 번 톡톡 → 상대 대시보드로 장난치러
          if (single) clearTimeout(single);
          single = null;
          lastTap = 0;
          prankRef.current();
        } else {
          // 한 번 → 점검 로그 (두 번째 탭을 잠깐 기다린 뒤)
          lastTap = Date.now();
          single = setTimeout(() => {
            single = null;
            diagRef.current();
          }, DOUBLE_TAP_MS);
        }
        grabbed = false;
      },
      onPanResponderTerminate: () => {
        if (grabbed) dropRef.current();
        grabbed = false;
      },
    });
  });

  // ── 스타일 ─────────────────────────────────────────────────────────────────
  // 가려진 칸들의 자리 (오버레이 좌표)
  const coverBoxes = useMemo(
    () =>
      origin
        ? covers.map((r): Box => {
            const left = r.x - origin.x;
            const top = r.y - origin.y;
            return [left, top, left + r.w, top + r.h];
          })
        : [],
    [covers, origin],
  );
  /** 스프라이트의 왼쪽 위가 여기 들면 그 칸에 걸친다 */
  const spriteBoxes = useMemo(
    () =>
      coverBoxes.map(
        (b): Box => [
          b[0] - COVER_PAD - SPRITE_W,
          b[1] - COVER_PAD - SPRITE_H,
          b[2] + COVER_PAD,
          b[3] + COVER_BUBBLE,
        ],
      ),
    [coverBoxes],
  );
  const moverStyle = useAnimatedStyle(() => {
    // 날아서 지나갈 때도 마을 위에는 그리지 않는다 — 화면 밖으로 빼야 터치도 가로채지 않는다
    const covered = spriteBoxes.some(
      b => x.value > b[0] && x.value < b[2] && y.value > b[1] && y.value < b[3],
    );
    return { transform: [{ translateX: x.value }, { translateY: covered ? -10000 : y.value }] };
  });
  const floatStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: -bob.value * 4 * (1 - sink.value) + sink.value * 5 },
      { rotate: `${rot.value + lean.value}deg` },
    ],
  }));
  // 무시할 땐 고개를 휙 돌린다
  const flipStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: face.value }],
  }));
  // 홀로그램 깜빡임 — 대체로 은은하고, 글리치 순간엔 크게 흐려지거나 납작해진다
  // 분해·재조립 — 세로 빛줄기로 좁아지며 사라졌다가 다시 펴진다
  const warpStyle = useAnimatedStyle(() => ({
    opacity: 1 - warp.value,
    transform: [{ scaleX: 1 - warp.value * 0.88 }, { scaleY: 1 + warp.value * 0.5 }],
  }));
  const buildLine = useAnimatedStyle(() => ({
    opacity: warp.value > 0.02 && warp.value < 0.98 ? 1 : 0,
    transform: [{ translateY: (1 - warp.value) * SPRITE_H }],
  }));
  const holoStyle = useAnimatedStyle(() => {
    const k = Math.floor(clk.value * 180);
    const on = rnd(k, 2) < glitch.value;
    return {
      opacity: 0.84 + rnd(k, 1) * 0.14 - (on ? 0.3 * rnd(k, 50) : 0),
      transform: [{ scaleY: on && rnd(k, 51) > 0.7 ? 0.9 : 1 }],
    };
  });
  const scanStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (clk.value * 60) % 4 }],
  }));
  const beamWrap = useAnimatedStyle(() => ({
    opacity: beam.value > 0.02 ? 1 - warp.value : 0,
  }));
  const emitter = useAnimatedStyle(() => ({
    opacity: beam.value * (0.6 + 0.4 * (1 - bob.value)),
    transform: [{ scaleX: 0.7 + beam.value * 0.3 }],
  }));

  // 무시 중엔 말풍선을 덮어쓰되, 패치 진행률은 그대로 둔다
  // 점검 로그가 떠 있는 동안은 평소 말풍선을 감춘다
  const shownBubble = diag ? null : bubble;
  const bubbleKind: BubbleKind = mode === 'held' ? 'panic' : 'normal';

  return (
    <View
      ref={rootRef}
      collapsable={false}
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      onLayout={() => {
        measureRoot();
        setTimeout(measureRoot, 1800);
      }}
    >
      {ready && !hidden && trail && (
        <View key={trail.key} style={StyleSheet.absoluteFill} pointerEvents="none">
          {trail.pts.map((pt, i) =>
            coverBoxes.some(b => near(pt.x, pt.y, b, 2)) ? null : (
              <TrailDot key={i} pt={pt} index={i} progress={tp} />
            ),
          )}
        </View>
      )}
      {ready && !hidden && transfer && (
        <TransferFx key={transfer.key} tr={transfer} covers={coverBoxes} />
      )}
      {ready && !hidden && diag && (
        <DiagPanel
          key={diag.key}
          lines={diag.lines}
          x={x}
          y={y}
          originX={diag.ox}
          covers={coverBoxes}
          clk={clk}
          onTap={() => extendDiagRef.current()}
          onClose={() => closeDiagRef.current()}
        />
      )}
      {ready && !hidden && (
        <Animated.View style={[styles.mover, moverStyle]} pointerEvents="box-none">
          <Animated.View style={[styles.beam, beamWrap]} pointerEvents="none">
            {Array.from({ length: BEAM_ROWS }, (_, i) => (
              <BeamRow key={i} i={i} beam={beam} clk={clk} />
            ))}
            {[0, 1, 2, 3].map(i => (
              <Bit key={i} index={i} flow={flow} beam={beam} />
            ))}
            <Animated.View style={[styles.emitter, emitter]} />
          </Animated.View>

          {shownBubble ? <HoloBubble text={shownBubble} kind={bubbleKind} clk={clk} /> : null}

          <View {...pan.panHandlers} hitSlop={12}>
            <Animated.View style={[styles.sprite, floatStyle]}>
              <Animated.View style={[StyleSheet.absoluteFill, warpStyle]}>
                <Animated.View style={[StyleSheet.absoluteFill, holoStyle]}>
                  <Ghost color="rgba(255, 40, 120, 0.7)" dir={-1} clk={clk} glitch={glitch} />
                  <Ghost color="rgba(0, 220, 255, 0.7)" dir={1} clk={clk} glitch={glitch} />
                  <Animated.View style={[StyleSheet.absoluteFill, flipStyle]}>
                    {BANDS.map(([a, b], i) => (
                      <Band
                        key={i}
                        from={a}
                        to={b}
                        index={i}
                        tipsB={tips}
                        eye={eye}
                        blink={eyeBlink}
                        lookX={lookX}
                        lookDown={lookDown}
                        clk={clk}
                        glitch={glitch}
                      />
                    ))}
                  </Animated.View>
                  {mode === 'fix' && <ScreenGlow clk={clk} />}
                  {/* 주사선 */}
                  <View style={styles.scanClip} pointerEvents="none">
                    <Animated.View style={scanStyle}>
                      {Array.from({ length: 13 }, (_, i) => (
                        <View key={i} style={styles.scanLine} />
                      ))}
                    </Animated.View>
                  </View>
                </Animated.View>
              </Animated.View>
              <Animated.View style={[styles.buildLine, buildLine]} pointerEvents="none" />
              {mode === 'held' && (
                <>
                  <Sweat side={1} flow={flow} />
                  <Sweat side={-1} flow={flow} />
                </>
              )}
            </Animated.View>
          </View>

          {mode === 'fix' && <Laptop clk={clk} flow={flow} />}
        </Animated.View>
      )}
    </View>
  );
}

export default memo(HoloCritter);

const styles = StyleSheet.create({
  mover: { position: 'absolute', left: 0, top: 0, width: SPRITE_W, alignItems: 'center' },
  sprite: { width: SPRITE_W, height: SPRITE_H },
  packet: { position: 'absolute', width: 4, height: 4 },
  packetBig: { width: 6, height: 6 },
  link: { position: 'absolute', height: 1, backgroundColor: COLORS.greenBright },
  port: {
    position: 'absolute',
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2,
    borderColor: COLORS.cyan,
  },
  buildLine: {
    position: 'absolute',
    top: -1,
    left: -6,
    right: -6,
    height: 2,
    backgroundColor: COLORS.greenBright,
  },
  trailDot: {
    position: 'absolute',
    width: 2,
    height: 2,
    backgroundColor: COLORS.green,
  },
  beam: {
    position: 'absolute',
    top: SPRITE_H - 4,
    width: SPRITE_W,
    height: BEAM_H + 8,
  },
  beamRow: { position: 'absolute', height: 1.5, backgroundColor: COLORS.greenBright },
  bit: { position: 'absolute', top: BEAM_H, width: 2, height: 2, backgroundColor: COLORS.cyan },
  emitter: {
    position: 'absolute',
    top: BEAM_H,
    left: (SPRITE_W - 20) / 2,
    width: 20,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.greenBright,
    shadowColor: COLORS.green,
    shadowOpacity: 0.9,
    shadowRadius: 6,
    elevation: 4,
  },
  eyeHalo: {
    position: 'absolute',
    width: 2 * P + 8,
    height: P + 8,
    borderRadius: 6,
    backgroundColor: 'rgba(57, 255, 20, 0.32)',
  },
  eyeCore: {
    position: 'absolute',
    width: 2 * P,
    height: P,
    borderRadius: 1,
    backgroundColor: '#c8ffd6',
    shadowColor: '#39ff14',
    shadowOpacity: 1,
    shadowRadius: 4,
  },
  scanClip: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  scanLine: { height: 1, marginBottom: 3, backgroundColor: 'rgba(0, 0, 0, 0.35)' },
  // 화면 빛은 아래에서 비치므로 눈 아래 턱 쪽만 밝힌다
  screenGlow: {
    position: 'absolute',
    left: 3 * P,
    top: 9 * P + 1,
    width: 10 * P,
    height: 2 * P,
    backgroundColor: COLORS.cyan,
  },
  laptop: {
    position: 'absolute',
    top: 10 * P + 1,
    left: (SPRITE_W - 16 * LAPTOP_P) / 2,
    width: 16 * LAPTOP_P,
    height: LAPTOP.length * LAPTOP_P,
    alignItems: 'center',
  },
  laptopBody: { ...StyleSheet.absoluteFillObject },
  codeBit: {
    position: 'absolute',
    top: -4,
    fontFamily: FONTS.mono,
    fontSize: 8,
    fontWeight: '800',
    color: COLORS.greenBright,
  },
  sweat: {
    position: 'absolute',
    top: 8,
    width: 3,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.cyan,
  },
  bubbleSlot: {
    position: 'absolute',
    bottom: SPRITE_H + 8,
    left: (SPRITE_W - 160) / 2,
    width: 160,
    alignItems: 'center',
  },
  bubble: {
    minWidth: 30,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: COLORS.green,
    backgroundColor: 'rgba(0, 10, 4, 0.9)',
    alignItems: 'center',
  },
  leak: {
    position: 'absolute',
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(170, 255, 230, 1)',
  },
  diag: {
    position: 'absolute',
    top: 0,
    left: 0,
    borderWidth: 1,
    borderColor: COLORS.green,
    backgroundColor: 'rgba(0, 10, 4, 0.96)',
    overflow: 'hidden',
  },
  diagInner: { paddingHorizontal: 8, paddingVertical: 6 },
  diagExplain: { marginTop: 4 },
  diagExplainHead: { fontFamily: FONTS.mono, fontSize: 10, fontWeight: '900' },
  diagExplainText: {
    marginTop: 1,
    fontFamily: FONTS.mono,
    fontSize: 10,
    lineHeight: 13,
    color: COLORS.white,
  },
  diagHint: {
    marginTop: 4,
    fontFamily: FONTS.mono,
    fontSize: 9,
    color: COLORS.greenDim,
  },
  diagHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  diagCmd: { fontFamily: FONTS.mono, fontSize: 10, fontWeight: '800', color: COLORS.cyan },
  diagRow: { flexDirection: 'row', alignItems: 'center', height: 14 },
  diagLabel: {
    width: 44,
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.greenDim,
  },
  diagValue: { flex: 1, fontFamily: FONTS.mono, fontSize: 10 },
  diagMark: {
    width: 12,
    textAlign: 'right',
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '900',
  },
  diagFoot: { marginTop: 4, paddingTop: 3, borderTopWidth: 1 },
  diagSum: { fontFamily: FONTS.mono, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  diagScan: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 1,
    backgroundColor: 'rgba(0, 255, 255, 0.8)',
  },
  bubbleScan: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    height: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  bubblePanic: { borderColor: COLORS.amber },
  bubbleText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.greenBright,
  },
  bubblePanicText: { color: COLORS.amber },
});

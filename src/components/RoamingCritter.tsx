import React, { memo, useEffect, useRef, useState } from 'react';
import { Dimensions, PanResponder, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeOut,
  ZoomIn,
  useAnimatedReaction,
  useAnimatedStyle,
  SharedValue,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, FONTS } from '@/theme';
import {
  blockedRects,
  cleanSection,
  dustLevel,
  isSectionBlocked,
  onBlockChange,
  SectionRect,
  sectionRects,
} from '@/utils/sectionRects';
import { LIVE_LINK_SECTION, useCrossLinkStore } from '@/store/useCrossLinkStore';
import { useMediaStore } from '@/store/useMediaStore';
import { broomDir, broomMode, broomSection, broomX } from '@/utils/broom';
import { FallKind } from '@/utils/season';
import { getFallKind, useFallKind } from '@/hooks/useFallKind';
import {
  Book,
  Campfire,
  Sculpt,
  SculptSpec,
  SnowBall,
  SnowThrow,
  Splash,
  SweetPotato,
  Umbrella,
  UMBRELLA_RISE,
} from './SeasonProps';
import { usePrankStore } from '@/store/usePrankStore';

// ── 도트 스프라이트 ───────────────────────────────────────────────────────────
// 동그란 우주 헬멧을 쓴 몽글이. 발 없이 둥실 떠다닌다. 16×16 픽셀, 한 픽셀 = P dp.
// . 투명  o 외곽선  y 안테나 별  g 헬멧 유리  h 유리 반사광  f 얼굴  c 볼터치
// r 헬멧 목둘레  b 우주복  s 배지

const P = 3;
const BODY = [
  '.......y........',
  '.......o........',
  '.....oooooo.....',
  '...oohhggggoo...',
  '..ohhggggggggo..',
  '.ohgffffffffggo.',
  'ohgffffffffffggo',
  'oggffffffffffggo',
  'oggffffffffffggo',
  'oggfcffffffcfggo',
  '.oggffffffffggo.',
  '..oggggggggggo..',
  '..orrrrrrrrrro..',
  '.obbbbbssbbbbbo.',
  '.obbbbbbbbbbbbo.',
];
// 물결치는 밑단 — 두 프레임을 번갈아 보여 둥실거리는 느낌을 낸다
const HEM_A = '.oo..oo..oo..oo.';
const HEM_B = '...oo..oo..oo...';
const HEM_Y = 15;

type Eye = [number, number][];
const EYES_OPEN: Eye = [
  [5, 7],
  [5, 8],
  [10, 7],
  [10, 8],
];
const EYES_CLOSED: Eye = [
  [4, 8],
  [5, 8],
  [10, 8],
  [11, 8],
];
// 책을 내려다보는 눈
const EYES_DOWN: Eye = [
  [5, 8],
  [5, 9],
  [10, 8],
  [10, 9],
];
const EYES_X: Eye = [
  [4, 7],
  [6, 7],
  [5, 8],
  [4, 9],
  [6, 9],
  [9, 7],
  [11, 7],
  [10, 8],
  [9, 9],
  [11, 9],
];

const SPRITE_W = 16 * P;
const SPRITE_H = 16 * P;
const SCREEN_W = Dimensions.get('window').width;

const PALETTE: Record<string, string> = {
  o: '#2A1840',
  y: '#FFE27A',
  g: '#9FD3FF',
  h: '#FFFFFF',
  f: '#FFE8F0',
  c: '#FF8FB3',
  r: '#E8E3F5',
  b: '#C9A7FF',
  s: '#FFE27A',
  e: '#2A1840',
};

/** 같은 색이 이어지는 픽셀은 하나의 View 로 합쳐 뷰 개수를 줄인다 */
function PixelRow({ row, y }: { row: string; y: number }) {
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
            left: i * P,
            top: y * P,
            width: (j - i) * P,
            height: P,
            backgroundColor: PALETTE[ch],
          }}
        />,
      );
    }
    i = j;
  }
  return <>{runs}</>;
}

function SpriteBodyImpl() {
  return (
    <>
      {BODY.map((r, y) => (
        <PixelRow key={y} row={r} y={y} />
      ))}
    </>
  );
}
const SpriteBody = memo(SpriteBodyImpl);

function Eyes({ pts }: { pts: Eye }) {
  return (
    <>
      {pts.map(([x, y]) => (
        <View
          key={`${x}-${y}`}
          style={{
            position: 'absolute',
            left: x * P,
            top: y * P,
            width: P,
            height: P,
            backgroundColor: PALETTE.e,
          }}
        />
      ))}
    </>
  );
}

// ── 호버 에너지 입자 ─────────────────────────────────────────────────────────
// 밑단에서 아래로 흘러내리며 사라지는 도트. 세기(thrust)에 따라 길이·밝기가 바뀐다.

const MOTE_X = [0.3, 0.62, 0.45, 0.78];

function EnergyMote({
  index,
  flow,
  thrust,
  lean,
}: {
  index: number;
  flow: SharedValue<number>;
  thrust: SharedValue<number>;
  lean: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const ph = (flow.value + index / 4) % 1;
    return {
      opacity: (1 - ph) * Math.min(1, thrust.value) * 0.9,
      transform: [
        { translateX: -lean.value * ph * 0.9 },
        { translateY: ph * (6 + thrust.value * 12) },
        { scale: 1 - ph * 0.5 },
      ],
    };
  });
  return <Animated.View style={[styles.mote, { left: MOTE_X[index] * SPRITE_W - P / 2 }, style]} />;
}

// ── 이동 경로 ────────────────────────────────────────────────────────────────

interface TrailPoint {
  x: number;
  y: number;
  t: number; // 곡선 위 진행도
}

const TRAIL_GAP = 16;

/** 베지어 곡선을 일정 간격 점으로 나눈다 (스프라이트 밑단 기준) */
function sampleCurve(c: number[]): TrailPoint[] {
  const at = (v: number) => {
    const u = 1 - v;
    return {
      x: u * u * c[0] + 2 * u * v * c[2] + v * v * c[4] + SPRITE_W / 2,
      y: u * u * c[1] + 2 * u * v * c[3] + v * v * c[5] + SPRITE_H + 4,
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

/** 연하게 그려졌다가, 몽글이가 지나가면 뒤에서부터 사라지는 점 */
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
    return { opacity: passed > 0 ? Math.max(0, 0.32 * (1 - passed * 5)) : 0.32 };
  });
  return (
    <Animated.View
      entering={FadeIn.delay(index * 9).duration(220)}
      style={[styles.trailDot, { left: pt.x - 1.5, top: pt.y - 1.5 }, style]}
    />
  );
}

// ── 행동 ─────────────────────────────────────────────────────────────────────

const GRAWLIX = ['#@!$', '&%#!', '@#$%?!', '!!@#', '$#*!', '?!#@', '♪~', '…?', '!!'];
const TRAVEL_TALK = ['~♪', '@#~!', '$%~♪', '!@~'];
const SLEEPY = ['zZ', '…', '♡'];

type Mode = 'idle' | 'move' | 'rest' | 'talk' | 'down' | 'clean' | 'held' | 'play';
/** 계절 놀이 중에 들고 있는 소품 */
type Prop = 'book' | 'fire' | 'potato' | 'snowball' | null;
interface PlayFx {
  key: number;
  type: 'splash' | 'throw';
  dir: number;
}

const GRAB_TALK = ['!!@#', '@#$!', '?!?!', '&%!!'];
const DROP_TALK = ['?@#', '♪', '#!?', '…?'];
/** 모드별 호버 에너지 세기 */
const THRUST: Record<Mode, number> = {
  idle: 0.6,
  move: 1,
  rest: 0.25,
  talk: 0.7,
  down: 0,
  clean: 0.5,
  held: 1.35,
  play: 0.5,
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const CLEAN_TALK = ['#$%!', '@#*~', '!%&@', '*@#$!'];
/** 이 이상 쌓여 있으면 도착하자마자 치우거나 갖고 논다 */
const DUSTY = 0.3;
/** 눈사람·눈토끼를 빚으려면 이만큼은 쌓여 있어야 한다 */
const SCULPT_SNOW = 0.32;
/** 눈덩이를 굴리는 속도 (px/s) */
const ROLL_SPEED = 95;
/** 눈 조각이 녹아 사라지기까지 */
const SCULPT_LIFE_MS = 5 * 60_000;
const READ_TALK = ['…', '📖', '오…!', 'ㅎㅎ', '흠흠', '…♪', '헉!?'];
const ROAST_TALK = ['타닥타닥…', '언제 익지~', '솔솔~♨', '거의 다 됐다!'];
const SPLASH_TALK = ['첨벙!', '찰박!', '첨벙첨벙♪', '히히~'];
const THROW_TALK = ['에잇!', '받아라~', '얍!'];
/** 청소할 땐 바닥 가까이 내려와 빗자루가 쌓인 더미에 닿게 한다 */
const CLEAN_DIP = 10;
/** 빗자루 끝이 몸 중심에서 앞으로 나와 있는 거리 */
const BROOM_REACH_X = SPRITE_W / 2 + 8;
/** 한 번 쓸고 지나가는 속도 (px/s) */
const SWEEP_SPEED = 170;

// ── 도트 빗자루 ──────────────────────────────────────────────────────────────
// 손잡이(갈색) + 묶음 끈(보라) + 솔(노랑). 몸 앞쪽 바닥에 대고 좌우로 쓱쓱 흔든다.

const BROOM_ROWS = [
  '...hh...',
  '...hh...',
  '...hh...',
  '...hh...',
  '...hh...',
  '...hh...',
  '...hh...',
  '..bbbb..',
  '.ssssss.',
  '.sSsSss.',
  'ssSssSss',
  'sSssSsSs',
];
const BROOM_PALETTE: Record<string, string> = {
  h: '#A0673A',
  b: '#C9A7FF',
  s: '#FFE27A',
  S: '#E0B84A',
};
const BP = 2;
const BROOM_W = 8 * BP;
const BROOM_H = BROOM_ROWS.length * BP;

const BroomPixels = memo(function BroomPixels() {
  return (
    <>
      {BROOM_ROWS.map((row, y) => {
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
                  left: i * BP,
                  top: y * BP,
                  width: (j - i) * BP,
                  height: BP,
                  backgroundColor: BROOM_PALETTE[ch],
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

/** 쓸려 나가는 부스러기 색 — 지금 쌓이는 것에 맞춘다 */
const PUFF_COLORS: Record<FallKind, string[]> = {
  petal: ['#FFB7C5', '#FFFFFF', '#FFD1DC', '#FF99BB', '#FBE3EA'],
  snow: ['#FFFFFF', '#EEF6FF', '#DCEBFF', '#FFFFFF', '#EEF6FF'],
  rain: ['#9CCBFF', '#CFE6FF', '#6FAEF0', '#9CCBFF', '#CFE6FF'],
  leaf: ['#E0822B', '#E8B23C', '#C8452C', '#B5651D', '#F0C75E'],
  green: ['#7CC96B', '#A5DB7A', '#58B368', '#8FD694', '#3F9E5A'],
};

/** 솔 끝에서 앞으로 튀어 나가는 부스러기 */
function SweepPuff({
  index,
  flow,
  color,
}: {
  index: number;
  flow: SharedValue<number>;
  color: string;
}) {
  const style = useAnimatedStyle(() => {
    const ph = (flow.value * 1.3 + index / 5) % 1;
    return {
      opacity: (1 - ph) * 0.95,
      transform: [
        { translateX: ph * (14 + index * 4) },
        { translateY: -Math.sin(ph * Math.PI) * (8 + index * 3) },
        { rotate: `${ph * 240}deg` },
      ],
    };
  });
  return (
    <Animated.View style={[styles.puff, { backgroundColor: color }, style]} pointerEvents="none" />
  );
}

/** 청소 중에만 나타나는 빗자루 + 부스러기 (몸이 바라보는 쪽으로 뒤집힌다) */
function Broom({
  face,
  flow,
  kind,
}: {
  face: SharedValue<number>;
  flow: SharedValue<number>;
  kind: FallKind;
}) {
  const swish = useSharedValue(0);
  useEffect(() => {
    swish.set(
      withRepeat(withTiming(1, { duration: 230, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
    return () => cancelAnimation(swish);
  }, [swish]);
  const flipStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: face.value }] }));
  const armStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${-38 + swish.value * 26}deg` }],
  }));
  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      exiting={FadeOut.duration(200)}
      style={[styles.broomBox, flipStyle]}
      pointerEvents="none"
    >
      <Animated.View style={[styles.broomArm, armStyle]}>
        <BroomPixels />
      </Animated.View>
      <View style={styles.puffs}>
        {PUFF_COLORS[kind].map((c, i) => (
          <SweepPuff key={i} index={i} flow={flow} color={c} />
        ))}
      </View>
    </Animated.View>
  );
}

// ── 할 일 우선순위 ───────────────────────────────────────────────────────────
// 하던 일(청소·크로스 매치·장난·수습)은 끝까지 하고, 그 사이 들어온 일은 우선순위대로 줄 세워 이어서 한다.
// 돌아다니기·쉬기 같은 일상 행동은 언제든 끊고 할 일을 먼저 한다.
type TaskKind = 'prankOut' | 'prankFix' | 'cross' | 'clean';
const PRIO: Record<TaskKind, number> = { prankOut: 0, prankFix: 1, cross: 2, clean: 3 };
/** 더블 탭 판정 간격 */
const DOUBLE_TAP_MS = 280;
const PLOT_TALK = ['히히…', '음흉♪', '뭐 하지~', '@#~♪', '몰래몰래'];
const BUSY_TALK = ['잠깐만~!', '바빠♪', '이거 먼저!'];
/** 장난을 다 수습했을 때 — 무작위 */
const DONE_TALK = [
  '휴~ 다 고쳤다 ✧',
  '말끔해졌다♪',
  '새싹처럼 반짝✿',
  '꽃잎 정리 끝~',
  '다음엔 안 속아!',
  '흥, 별거 아니네♪',
  '물 주고 끝~🌱',
  '꽃바람 최고♪',
  '반짝반짝 원상복구~',
  '내 섹션은 내가 지킨다!',
  '하나도 안 놀랐거든?!',
  '숲속처럼 상쾌해~🍃',
  '꽃향기 남겨 뒀어♪',
  '두고 봐 ohs…!',
];

/** 말풍선 등장 — 88% 크기에서 살짝만 통통 (예전 ZoomIn 스프링은 너무 출렁였다) */
const bubbleIn = () => {
  'worklet';
  const spring = { damping: 15, stiffness: 320, mass: 0.6 };
  return {
    initialValues: { opacity: 0, transform: [{ translateY: 3 }, { scale: 0.88 }] },
    animations: {
      opacity: withTiming(1, { duration: 120 }),
      transform: [{ translateY: withSpring(0, spring) }, { scale: withSpring(1, spring) }],
    },
  };
};

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

interface Origin {
  x: number;
  y: number;
}

/** 가려진 칸 둘레에 두는 여유 — 빗자루·효과와 머리 위 말풍선까지 */
const COVER_PAD = 16;
const COVER_BUBBLE = 40;

/** 섹션 하단에서 떠 있을 높이와 좌우 범위 (오버레이 좌표) */
function groundOf(r: SectionRect, o: Origin) {
  return {
    y: r.y - o.y + r.h - SPRITE_H - 16,
    minX: r.x - o.x + 12,
    maxX: r.x - o.x + r.w - SPRITE_W - 12,
  };
}

/**
 * 대시보드 전체에 하나만 있는 도트 몽글이.
 * 섹션 하단을 둥실둥실 떠다니다 쉬거나 #@!$ 투덜대고, 가끔 다른 섹션으로 날아간다.
 * 눈·비·꽃잎·낙엽이 쌓인 섹션에 가면 쓸어서 치우거나, 계절에 맞게 그걸 갖고 논다
 * (눈사람·눈싸움 / 우산 쓰고 물웅덩이 첨벙 / 낙엽 속 독서·군고구마).
 * 누르면 "띵!" 하고 뒤집혀 떨어졌다가 투덜대며 일어난다.
 */
function RoamingCritter({ hidden = false }: { hidden?: boolean }) {
  const rootRef = useRef<View>(null);
  const originRef = useRef<Origin | null>(null);
  const [ready, setReady] = useState(false);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [covers, setCovers] = useState<SectionRect[]>(blockedRects);
  useEffect(() => onBlockChange(() => setCovers(blockedRects())), []);
  const [mode, setMode] = useState<Mode>('idle');
  const [bubble, setBubble] = useState<string | null>(null);
  const [prop, setProp] = useState<Prop>(null);
  const [fx, setFx] = useState<PlayFx | null>(null);
  const [sculpts, setSculpts] = useState<SculptSpec[]>([]);
  const kind = useFallKind();
  const hiddenRef = useRef(hidden);
  useEffect(() => {
    hiddenRef.current = hidden;
  }, [hidden]);
  const knockRef = useRef<() => void>(() => {});
  const grabRef = useRef<() => void>(() => {});
  const dragRef = useRef<(dx: number, dy: number, vx: number) => void>(() => {});
  const dropRef = useRef<() => void>(() => {});
  const prankRef = useRef<() => void>(() => {});

  const x = useSharedValue(-100);
  const y = useSharedValue(-100);
  const bob = useSharedValue(0);
  const hem = useSharedValue(0);
  const rot = useSharedValue(0);
  const lean = useSharedValue(0);
  const sink = useSharedValue(0);
  const face = useSharedValue(1);
  const thrust = useSharedValue(0.6);
  const flow = useSharedValue(0);
  // 섹션 간 이동 경로 (2차 베지어: 시작·제어·도착점) 와 진행도
  const curve = useSharedValue([0, 0, 0, 0, 0, 0]);
  const tp = useSharedValue(0);
  const onCurve = useSharedValue(0);
  const [trail, setTrail] = useState<{ key: number; pts: TrailPoint[] } | null>(null);
  // 오버레이의 window x — 빗자루 끝 위치를 화면 좌표로 바꿀 때 쓴다
  const ox = useSharedValue(0);
  const sweeping = useSharedValue(0);
  // 굴리는 눈덩이 크기 (0..1)
  const ball = useSharedValue(0.35);

  // 청소하는 동안 빗자루 끝 위치를 쌓인 더미에 흘려 보낸다
  useAnimatedReaction(
    () => (sweeping.value ? x.value + ox.value + SPRITE_W / 2 + face.value * BROOM_REACH_X : null),
    v => {
      if (v == null) return;
      broomX.set(v);
      broomDir.set(face.get());
    },
  );

  // 경로를 타는 동안은 진행도에 맞춰 위치를 곡선 위로 옮긴다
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

  // 둥실거림·밑단 물결은 항상 UI 스레드에서 반복
  useEffect(() => {
    bob.set(
      withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
    hem.set(withRepeat(withTiming(1, { duration: 420, easing: Easing.linear }), -1, true));
    flow.set(withRepeat(withTiming(1, { duration: 520, easing: Easing.linear }), -1, false));
  }, [bob, hem, flow]);

  // 움직임에 맞춰 호버 에너지 세기를 바꾼다
  useEffect(() => {
    thrust.set(withTiming(THRUST[mode], { duration: 260 }));
  }, [mode, thrust]);

  const measureRoot = () => {
    rootRef.current?.measureInWindow((wx, wy) => {
      originRef.current = { x: wx, y: wy };
      setOrigin(o => (o && o.x === wx && o.y === wy ? o : { x: wx, y: wy }));
      ox.set(wx);
      setReady(true);
    });
  };

  // ── 행동 루프 ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!ready) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let section: number | null = null;
    let pos = { x: 0, y: 0 };
    let down = false;

    const later = (fn: () => void, ms: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(fn, ms);
    };
    const sections = () => Array.from(sectionRects.entries());
    const groundFor = (id: number | null) => {
      const r = id != null ? sectionRects.get(id) : undefined;
      return r && originRef.current ? groundOf(r, originRef.current) : null;
    };

    const moveTo = (tx: number, ty: number, dur: number, after: () => void) => {
      face.set(tx < pos.x ? -1 : 1);
      lean.set(withTiming(tx < pos.x ? -8 : 8, { duration: 250 }));
      x.set(withTiming(tx, { duration: dur, easing: Easing.inOut(Easing.quad) }));
      // y 는 다른 곡선으로 움직여 날아갈 때 살짝 호를 그린다
      y.set(withTiming(ty, { duration: dur, easing: Easing.inOut(Easing.cubic) }));
      later(() => {
        pos = { x: tx, y: ty };
        lean.set(withSpring(0, { damping: 8 }));
        after();
      }, dur);
    };

    // 다른 섹션으로: 연한 경로를 먼저 그리고, 그 길을 타고 날아간다
    const stopTravel = () => {
      onCurve.set(0);
      cancelAnimation(tp);
      setTrail(null);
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
        tp.set(withTiming(1, { duration: dur, easing: Easing.inOut(Easing.cubic) }));
        later(() => {
          onCurve.set(0);
          pos = { x: tx, y: ty };
          lean.set(withSpring(0, { damping: 8 }));
          setTrail(null);
          after();
        }, dur + 30);
      }, 650);
    };

    const endBroom = () => {
      sweeping.set(0);
      broomSection.set(-1);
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
      endBroom();
      stopTravel();
      if (timer) clearTimeout(timer);
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(rot);
      rot.set(withSpring(0, { damping: 10 }));
      sink.set(withSpring(0, { damping: 10 }));
      lean.set(withSpring(0, { damping: 8 }));
      pos = { x: x.get(), y: y.get() };
    };

    const start = (k: TaskKind) => {
      busy = k;
      halt();
      runners[k]();
    };

    /** 할 일을 맡긴다 — 바쁘면(청소 중·잡힘·띵!) 우선순위대로 줄 선다 */
    const request = (k: TaskKind) => {
      if (busy === k || queue.includes(k)) return;
      if (busy || held || down) {
        queue.push(k);
        queue.sort((a, b) => PRIO[a] - PRIO[b]);
        return;
      }
      start(k);
    };

    const settle = (ms: [number, number] = [500, 1500]) => {
      busy = null;
      endBroom();
      broomMode.set(0);
      setProp(null);
      setFx(null);
      setBubble(null);
      setMode('idle');
      // 밀린 일이 있으면 바로 이어서
      const queued = held || down ? undefined : queue.shift();
      if (queued) return later(() => start(queued), 350);
      later(next, rand(ms[0], ms[1]));
    };

    // 바닥에 바짝 붙어 좌우로 오가며 쓸기 — 빗자루가 지나간 자리의 더미가 쓸려 날아간다
    const sweepPass = (g: { minX: number; maxX: number }) =>
      Math.max(700, ((g.maxX - g.minX) / SWEEP_SPEED) * 1000);
    const sweep = (passes: number, after: () => void) => {
      const g = groundFor(section);
      if (!g || passes === 0) return after();
      const tx = pos.x < (g.minX + g.maxX) / 2 ? g.maxX : g.minX;
      rot.set(
        withRepeat(
          withSequence(withTiming(-7, { duration: 150 }), withTiming(7, { duration: 150 })),
          -1,
          true,
        ),
      );
      moveTo(tx, g.y + CLEAN_DIP, Math.max(600, (Math.abs(tx - pos.x) / SWEEP_SPEED) * 1000), () =>
        sweep(passes - 1, after),
      );
    };

    const clean = () => {
      const g = groundFor(section);
      if (!g || section == null) return settle();
      // 청소는 끝까지 — 그 사이 온 크로스 매치·장난은 줄 서서 기다린다
      busy = 'clean';
      const id = section;
      // 먼저 가까운 쪽 끝으로 가서, 반대쪽 끝까지 두 번 왕복하듯 쓴다
      const passes = 3;
      const estimate = 450 + passes * sweepPass(g) + 300;
      broomMode.set(0);
      setProp(null);
      setFx(null);
      setMode('clean');
      setBubble(pick(CLEAN_TALK));
      cleanSection(id, estimate);
      broomSection.set(id);
      sweeping.set(1);
      const startX = pos.x < (g.minX + g.maxX) / 2 ? g.minX : g.maxX;
      moveTo(startX, g.y + CLEAN_DIP, 450, () => {
        setBubble(null);
        sweep(passes, () => {
          endBroom();
          cancelAnimation(rot);
          rot.set(withSpring(0, { damping: 10 }));
          y.set(withSpring(g.y, { damping: 12 }));
          pos = { x: pos.x, y: g.y };
          setBubble('✧!✧');
          later(() => settle([800, 1600]), 1300);
        });
      });
    };

    // ── 계절 놀이 ───────────────────────────────────────────────────────────
    // 쌓인 걸 그냥 치우기만 하지 않고, 가끔은 그걸 갖고 논다.
    // 놀이도 청소처럼 끝까지 한다 (그 사이 들어온 일은 줄 선다).
    const stopWiggle = () => {
      cancelAnimation(rot);
      rot.set(withSpring(0, { damping: 10 }));
    };
    const wiggle = (deg: number, ms: number) =>
      rot.set(
        withRepeat(
          withSequence(withTiming(-deg, { duration: ms }), withTiming(deg, { duration: ms })),
          -1,
          true,
        ),
      );
    const meltSculpt = (id: number) => setSculpts(list => list.filter(v => v.section !== id));

    // 눈: 눈덩이를 굴려 몸통·머리를 만들고 눈사람(또는 눈토끼)을 세운다
    const sculpt = () => {
      const g = groundFor(section);
      if (!g || section == null) return settle();
      const range = g.maxX - g.minX;
      if (range < 150) return clean();
      busy = 'clean';
      const id = section;
      const type: SculptSpec['type'] = Math.random() < 0.65 ? 'snowman' : 'bunny';
      const key = Date.now();
      const gy = g.y + CLEAN_DIP;
      // 몸통을 내려놓을 자리(cx) — 왼쪽 끝에서 굴려 와 놓고, 오른쪽 끝에서 굴려 와 머리를 얹는다
      const p1 = g.minX + range * 0.45;
      const cx = p1 + SPRITE_W + 8;
      const p2 = cx + 8;
      const d1 = Math.max(1400, ((p1 - g.minX) / ROLL_SPEED) * 1000);
      const d2 = Math.max(1400, ((g.maxX - p2) / ROLL_SPEED) * 1000);
      const setStage = (stage: number) =>
        setSculpts(list => [
          ...list.filter(v => v.key !== key),
          { key, section: id, type, x: cx, y: gy + SPRITE_H + 6, stage },
        ]);
      const roll = (to: number, dur: number, grow: number, after: () => void) => {
        ball.set(0.3);
        ball.set(withTiming(grow, { duration: dur, easing: Easing.out(Easing.quad) }));
        setProp('snowball');
        broomSection.set(id);
        sweeping.set(1);
        wiggle(5, 180);
        moveTo(to, gy, dur, () => {
          sweeping.set(0);
          stopWiggle();
          setProp(null);
          after();
        });
      };

      setMode('play');
      setBubble(type === 'snowman' ? '눈사람 만들자!' : '눈토끼 만들자!');
      broomMode.set(1);
      cleanSection(id, 500 + d1 + 700 + 600 + d2 + 300);
      moveTo(g.minX, gy, 500, () => {
        setBubble('영차~');
        roll(p1, d1, 1, () => {
          setStage(1);
          setBubble('하나!');
          later(() => {
            setBubble(null);
            moveTo(g.maxX, gy, 600, () => {
              setBubble('영차영차~');
              roll(p2, d2, 0.72, () => {
                endBroom();
                setStage(2);
                setBubble('둘!');
                later(() => {
                  setStage(3);
                  setBubble(type === 'snowman' ? '⛄ 완성!' : '🐇 완성!');
                  // 신나서 폴짝폴짝
                  y.set(
                    withRepeat(
                      withSequence(
                        withTiming(gy - 16, { duration: 170, easing: Easing.out(Easing.quad) }),
                        withTiming(gy, { duration: 190, easing: Easing.in(Easing.quad) }),
                      ),
                      3,
                    ),
                  );
                  // 얼마 뒤 스르르 녹는다
                  setTimeout(
                    () => setSculpts(list => list.filter(v => v.key !== key)),
                    SCULPT_LIFE_MS,
                  );
                  later(() => {
                    y.set(withSpring(g.y, { damping: 12 }));
                    pos = { x: pos.x, y: g.y };
                    settle([900, 1800]);
                  }, 2400);
                }, 800);
              });
            });
          }, 700);
        });
      });
    };

    // 눈: 뭉친 눈을 양쪽으로 던지며 논 다음 치운다
    const snowFight = () => {
      const g = groundFor(section);
      if (!g) return settle();
      busy = 'clean';
      setMode('play');
      setBubble('눈싸움이다~!');
      let n = 0;
      const toss = () => {
        if (n >= 3) return later(clean, 700);
        const dir = n % 2 === 0 ? 1 : -1;
        face.set(dir);
        setBubble(THROW_TALK[n]);
        setFx({ key: Date.now(), type: 'throw', dir });
        y.set(
          withSequence(withTiming(g.y - 12, { duration: 140 }), withTiming(g.y, { duration: 200 })),
        );
        n += 1;
        later(toss, 1150);
      };
      later(toss, 900);
    };

    // 비: 우산을 쓴 채 물웅덩이에서 첨벙첨벙 뛰고 나서 물을 쓸어 낸다
    const splash = () => {
      const g = groundFor(section);
      if (!g) return settle();
      busy = 'clean';
      setMode('play');
      setBubble('물웅덩이다~♪');
      let n = 0;
      const jump = () => {
        if (n >= 5) return later(clean, 700);
        n += 1;
        y.set(
          withSequence(
            withTiming(g.y - 20, { duration: 210, easing: Easing.out(Easing.quad) }),
            withTiming(g.y + 9, { duration: 180, easing: Easing.in(Easing.quad) }),
            withTiming(g.y, { duration: 130 }),
          ),
        );
        // 내려앉는 순간 물보라
        later(() => {
          setFx({ key: Date.now(), type: 'splash', dir: 1 });
          setBubble(pick(SPLASH_TALK));
          later(jump, 480);
        }, 390);
      };
      later(jump, 900);
    };

    // 낙엽: 낙엽 위에 앉아 책을 읽다가, 다 읽으면 쓸어 낸다
    const readBook = () => {
      if (!groundFor(section)) return settle();
      busy = 'clean';
      setMode('play');
      setProp('book');
      setBubble('책 읽을까~');
      sink.set(withSpring(1, { damping: 14 }));
      const pages = 4 + Math.floor(Math.random() * 3);
      let n = 0;
      const turn = () => {
        if (n >= pages) {
          setProp(null);
          sink.set(withSpring(0, { damping: 10 }));
          setBubble('재밌었다♪');
          return later(clean, 1300);
        }
        n += 1;
        setBubble(pick(READ_TALK));
        later(turn, 2200);
      };
      later(turn, 1600);
    };

    // 낙엽: 낙엽을 긁어모아 모닥불을 피우고 군고구마를 구워 먹는다
    const roast = () => {
      const g = groundFor(section);
      if (!g || section == null) return settle();
      busy = 'clean';
      const id = section;
      const eat = () => {
        setProp('potato');
        setBubble('앗뜨!');
        wiggle(8, 90);
        later(() => {
          stopWiggle();
          setBubble('냠냠♪');
          later(() => {
            setBubble('호호~ 맛있다♡');
            later(() => {
              sink.set(withSpring(0, { damping: 10 }));
              settle([900, 1700]);
            }, 1900);
          }, 1900);
        }, 1100);
      };
      broomMode.set(0);
      setMode('clean');
      setBubble('낙엽 모으자~');
      cleanSection(id, 450 + 2 * sweepPass(g) + 300);
      broomSection.set(id);
      sweeping.set(1);
      const startX = pos.x < (g.minX + g.maxX) / 2 ? g.minX : g.maxX;
      moveTo(startX, g.y + CLEAN_DIP, 450, () => {
        sweep(2, () => {
          endBroom();
          stopWiggle();
          // 모닥불 자리(몸 오른쪽)가 섹션 안에 들어오게
          const spot = clamp((g.minX + g.maxX) / 2 - 20, g.minX, Math.max(g.minX, g.maxX - 30));
          setMode('move');
          setBubble(null);
          moveTo(spot, g.y, 650, () => {
            face.set(1);
            setMode('play');
            setProp('fire');
            sink.set(withSpring(1, { damping: 14 }));
            setBubble('군고구마 굽자🍠');
            let n = 0;
            const wait = () => {
              if (n >= ROAST_TALK.length) return eat();
              setBubble(ROAST_TALK[n]);
              n += 1;
              later(wait, 1900);
            };
            later(wait, 1800);
          });
        });
      });
    };

    /** 쌓인 걸 보면: 그냥 치우거나, 계절에 맞게 갖고 논다 */
    const tend = () => {
      if (section == null) return settle();
      meltSculpt(section);
      const lv = dustLevel(section);
      const r = Math.random();
      switch (getFallKind()) {
        case 'snow':
          if (lv >= SCULPT_SNOW && r < 0.5) return sculpt();
          if (r < 0.7) return snowFight();
          break;
        case 'rain':
          if (r < 0.6) return splash();
          break;
        case 'leaf':
          if (r < 0.3) return readBook();
          if (r < 0.65) return roast();
          break;
        case 'green':
          if (r < 0.35) return readBook();
          break;
        default:
          break;
      }
      clean();
    };

    const next = () => {
      if (down || held || busy) return;
      const list = sections();
      if (list.length === 0) return later(next, 2000);
      let g = groundFor(section);
      if (!g) {
        // 처음이거나 지금 섹션이 사라졌으면(전체화면 등) 아무 섹션에서 시작
        const [id] = pick(list);
        section = id;
        g = groundFor(id)!;
        pos = { x: rand(g.minX, g.maxX), y: g.y };
        x.set(pos.x);
        y.set(pos.y);
      }
      if (section != null && dustLevel(section) >= DUSTY) return tend();
      const r = Math.random();

      // 많이 쌓인 섹션이 있으면 그쪽으로 더 자주 날아간다
      const others = list.filter(([k]) => k !== section);
      const dusty = others.filter(([k]) => dustLevel(k) >= DUSTY);
      if (others.length > 0 && (r < 0.2 || (dusty.length > 0 && r < 0.45))) {
        // 다른 섹션으로 날아가기
        const [id] = dusty.length > 0 && Math.random() < 0.7 ? pick(dusty) : pick(others);
        const tg = groundFor(id)!;
        const tx = rand(tg.minX, tg.maxX);
        const dist = Math.hypot(tx - pos.x, tg.y - pos.y);
        section = id;
        setMode('move');
        setBubble(Math.random() < 0.6 ? pick(TRAVEL_TALK) : null);
        travelTo(tx, tg.y, Math.min(5000, Math.max(1500, (dist / 150) * 1000)), () =>
          dustLevel(id) >= DUSTY ? tend() : settle(),
        );
      } else if (r < 0.55) {
        // 지금 섹션 하단을 둥실둥실 이동
        const tx = rand(g.minX, g.maxX);
        setMode('move');
        setBubble(Math.random() < 0.15 ? pick(GRAWLIX) : null);
        moveTo(tx, g.y, Math.max(500, (Math.abs(tx - pos.x) / 45) * 1000), () =>
          settle([400, 1400]),
        );
      } else if (r < 0.75) {
        // 내려앉아 쉬기
        setMode('rest');
        sink.set(withSpring(1, { damping: 14 }));
        setBubble(Math.random() < 0.5 ? pick(SLEEPY) : null);
        later(() => {
          sink.set(withSpring(0, { damping: 10 }));
          settle();
        }, rand(3500, 8000));
      } else {
        // 투덜투덜
        setMode('talk');
        setBubble(pick(GRAWLIX));
        rot.set(
          withSequence(
            withTiming(-10, { duration: 90 }),
            withTiming(10, { duration: 120 }),
            withTiming(-6, { duration: 100 }),
            withTiming(0, { duration: 100 }),
          ),
        );
        later(() => settle([600, 1800]), rand(1800, 2800));
      }
    };

    // ── 크로스 매치 링크: 라이브 링크로 날아가 ohs 의 펫을 맞이한다 ────────────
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

      // 몽글이는 왼쪽, 손님 자리는 오른쪽 옆
      let hx = g.minX + (g.maxX - g.minX) * 0.28;
      let gx = hx + GUEST_GAP;
      if (gx > g.maxX) {
        gx = g.maxX;
        hx = Math.max(g.minX, gx - GUEST_GAP);
      }
      const arrive = () => {
        face.set(1);
        setMode('talk');
        setBubble('!?');
        useCrossLinkStore.getState().hostReady({ x: hx, y: g.y }, { x: gx, y: g.y });
      };
      setMode('move');
      setBubble('♪!');
      if (section === LIVE_LINK_SECTION) {
        moveTo(hx, g.y, Math.max(400, (Math.abs(hx - pos.x) / 90) * 1000), arrive);
      } else {
        section = LIVE_LINK_SECTION;
        const dist = Math.hypot(hx - pos.x, g.y - pos.y);
        travelTo(hx, g.y, Math.min(3200, Math.max(1200, (dist / 220) * 1000)), arrive);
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
              withTiming(-8, { duration: 90 }),
              withTiming(8, { duration: 120 }),
              withTiming(0, { duration: 100 }),
            ),
          );
        } else {
          setBubble(null);
        }
      }
      if (st.phase === 'leave' && prev.phase !== 'leave') setBubble('또 와~ ♡');
      if (st.phase === 'idle') settle([900, 1600]);
    });

    // ── 장난 원정: 화면 오른쪽(ohs 대시보드 쪽)으로 날아갔다가 돌아온다 ────────
    const prank = () => usePrankStore.getState();
    let home = { x: 0, y: 0 };
    let plotTicker: ReturnType<typeof setInterval> | null = null;
    let fixTicker: ReturnType<typeof setInterval> | null = null;
    const stopTickers = () => {
      if (plotTicker) clearInterval(plotTicker);
      if (fixTicker) clearInterval(fixTicker);
      plotTicker = null;
      fixTicker = null;
    };
    // 화면 오른쪽 끝 너머 — 스프라이트가 완전히 사라지는 곳
    const offscreen = () => ({ x: SCREEN_W - (originRef.current?.x ?? 0) + 40, y: pos.y - 60 });

    /** 섹션 이동 때와 같은 점선 경로 비행으로 화면 밖까지 날아간다 */
    const depart = () => {
      const plan = prank().out.plan;
      stopTickers();
      cancelAnimation(rot);
      rot.set(withSpring(0, { damping: 10 }));
      setMode('move');
      setBubble(plan?.prankLines[0] ?? '히히♪');
      home = { ...pos };
      later(() => {
        const o = offscreen();
        travelTo(o.x, o.y, 1600, () => {
          setBubble(null);
          prank().departed();
        });
      }, 900);
    };

    /** 화면 밖에서 점선 경로를 따라 날아 제자리로 */
    const comeBack = () => {
      const plan = prank().out.plan;
      const o = { x: SCREEN_W - (originRef.current?.x ?? 0) + 40, y: home.y - 60 };
      pos = o;
      x.set(o.x);
      y.set(o.y);
      setMode('move');
      travelTo(home.x, home.y, 1700, () => {
        face.set(1);
        setMode('talk');
        prank().returned();
        // 깔깔대며 자랑
        setBubble(plan?.brag ?? '다녀왔지롱♪');
        rot.set(
          withRepeat(
            withSequence(withTiming(-10, { duration: 120 }), withTiming(10, { duration: 120 })),
            6,
            true,
          ),
        );
        later(() => {
          setBubble(plan?.prankLines[1] ?? '히히♪');
          later(() => {
            cancelAnimation(rot);
            rot.set(withSpring(0, { damping: 10 }));
            settle([1200, 2000]);
          }, 2200);
        }, 4200);
      });
    };

    runners.prankOut = () => {
      const ph = prank().out.phase;
      if (ph === 'plotting') {
        // 꼼지락거리며 작전 구상 — 장난이 정해지면 바로 출발
        setMode('talk');
        setBubble(pick(PLOT_TALK));
        rot.set(
          withRepeat(
            withSequence(withTiming(-5, { duration: 200 }), withTiming(5, { duration: 200 })),
            -1,
            true,
          ),
        );
        stopTickers();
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
      const fixHere = () => {
        const ms = prank().startFix();
        if (!ms) return settle();
        const g = groundFor(section);
        const started = Date.now();
        // 빗자루를 들고 좌우로 열심히 오가며 수습 (꽃잎은 건드리지 않는다)
        setMode('clean');
        setBubble(plan.victimLines[0] ?? '#@!$');
        let n = 0;
        stopTickers();
        fixTicker = setInterval(() => {
          n += 1;
          const p = Math.min(1, (Date.now() - started) / ms);
          const vl = plan.victimLines[Math.floor(n / 3) % plan.victimLines.length];
          setBubble(n % 3 === 1 ? vl : `${plan.fixAction} ${Math.round(p * 100)}%`);
        }, 700);
        const finish = () => {
          stopTickers();
          prank().fixDone();
          cancelAnimation(rot);
          rot.set(withSpring(0, { damping: 10 }));
          if (g) y.set(withSpring(g.y, { damping: 12 }));
          if (g) pos = { x: pos.x, y: g.y };
          setBubble(pick(DONE_TALK));
          later(() => settle([800, 1600]), 1800);
        };
        if (!g) return later(finish, ms);
        const passes = Math.max(2, Math.round(ms / sweepPass(g)));
        sweep(passes, () => {
          const left = ms - (Date.now() - started);
          if (left > 50) later(finish, left);
          else finish();
        });
      };
      const g = groundFor(plan.section);
      if (!g) return fixHere();
      // 장난 친 섹션으로 허겁지겁
      setMode('move');
      setBubble('!?!?');
      const tx = g.minX + (g.maxX - g.minX) * 0.3;
      if (section === plan.section) {
        moveTo(tx, g.y, Math.max(400, (Math.abs(tx - pos.x) / 160) * 1000), fixHere);
      } else {
        section = plan.section;
        const dist = Math.hypot(tx - pos.x, g.y - pos.y);
        travelTo(tx, g.y, Math.min(2600, Math.max(1000, (dist / 260) * 1000)), fixHere);
      }
    };
    runners.cross = summon;
    runners.clean = clean;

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
        // 누가 왔다! — 한가할 땐 깜짝
        if (i === 'arrive' && !busy && !held && !down) setBubble('…?!');
        if (i === 'pranked') request('prankFix');
      }
    });

    // ── 마을 탭이 보이면 그 칸에서 바로 나온다 ──────────────────────────────
    const evacuate = () => {
      setSculpts(list =>
        list.some(v => isSectionBlocked(v.section))
          ? list.filter(v => !isSectionBlocked(v.section))
          : list,
      );
      // 잡고 있는 중이면 놓을 때 가려지지 않은 칸을 고른다
      if (section == null || !isSectionBlocked(section) || held) return;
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
      stopTickers();
      halt();
      down = false;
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

    // 누르면 띵! 하고 뒤집혀 떨어진다
    knockRef.current = () => {
      if (down) return;
      if (busy) {
        // 하던 일은 계속 — 대신 대답만
        setBubble(pick(BUSY_TALK));
        return;
      }
      down = true;
      endBroom();
      stopTravel();
      if (timer) clearTimeout(timer);
      cancelAnimation(x);
      cancelAnimation(y);
      pos = { x: x.get(), y: y.get() };
      sink.set(withTiming(0, { duration: 80 }));
      lean.set(withTiming(0, { duration: 80 }));
      setMode('down');
      setBubble('띵!');
      rot.set(withSpring(180, { damping: 8, stiffness: 140 }));
      const g = groundFor(section);
      if (g) y.set(withTiming(g.y + 10, { duration: 260, easing: Easing.in(Easing.quad) }));
      later(() => {
        setBubble('@#$!');
        rot.set(withSpring(0, { damping: 9 }));
        if (g) y.set(withSpring(g.y, { damping: 10 }));
        later(() => {
          down = false;
          if (g) pos = { x: pos.x, y: g.y };
          settle();
        }, 1100);
      }, 2300);
    };

    // ── 잡아서 옮기기 ────────────────────────────────────────────────────────
    grabRef.current = () => {
      if (down || held) return;
      if (busy) {
        setBubble(pick(BUSY_TALK));
        return;
      }
      held = true;
      endBroom();
      stopTravel();
      if (timer) clearTimeout(timer);
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(rot);
      rot.set(withSpring(0, { damping: 12 }));
      sink.set(withTiming(0, { duration: 80 }));
      pos = { x: x.get(), y: y.get() };
      grabStart = { ...pos };
      setMode('held');
      setBubble(pick(GRAB_TALK));
    };

    dragRef.current = (dx, dy, vx) => {
      if (!held) return;
      x.set(grabStart.x + dx);
      y.set(grabStart.y + dy);
      // 끌려가는 반대쪽으로 대롱대롱
      lean.set(withSpring(clamp(-vx * 14, -28, 28), { damping: 9 }));
      if (Math.abs(vx) > 0.05) face.set(vx < 0 ? -1 : 1);
    };

    dropRef.current = () => {
      if (!held) return;
      held = false;
      lean.set(withSpring(0, { damping: 8 }));
      pos = { x: x.get(), y: y.get() };
      const o = originRef.current;
      const cx = pos.x + SPRITE_W / 2 + (o?.x ?? 0);
      const cy = pos.y + SPRITE_H / 2 + (o?.y ?? 0);
      // 놓은 위치의 섹션, 없으면 가장 가까운 섹션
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
        if (dustLevel(target) >= DUSTY) return tend();
        setBubble(pick(DROP_TALK));
        later(() => settle([600, 1400]), 1200);
      }, dur);
    };

    // ── 두 번 톡톡 → 장난치러 출발 ───────────────────────────────────────────
    prankRef.current = () => {
      if (held) return;
      const ps = prank();
      const quiet = !busy && !down;
      if (ps.out.phase !== 'idle') {
        if (quiet) setBubble('벌써 가는 중♪');
        return;
      }
      const left = ps.cooldownUntil - Date.now();
      if (left > 0) {
        if (quiet) setBubble(`${Math.ceil(left / 1000)}초만 쉬고♪`);
        return;
      }
      // 스토어가 plotting 으로 바뀌면 구독에서 prankOut 을 맡긴다
      ps.request();
    };

    if (useCrossLinkStore.getState().phase === 'summon') request('cross');
    else later(next, 2200);
    return () => {
      if (timer) clearTimeout(timer);
      stopTickers();
      endBroom();
      broomMode.set(0);
      unsubBlock();
      unsubCross();
      unsubPrank();
    };
  }, [ready, x, y, rot, lean, sink, face, curve, tp, onCurve, sweeping, ball]);

  // 살짝 탭 → 띵!, 끌면 → 잡아서 옮기기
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
        if (!grabbed && Math.abs(g.dx) + Math.abs(g.dy) > 8) {
          grabbed = true;
          grabRef.current();
        }
        if (grabbed) dragRef.current(g.dx, g.dy, g.vx);
      },
      onPanResponderRelease: () => {
        if (grabbed) {
          dropRef.current();
        } else if (Date.now() - lastTap < DOUBLE_TAP_MS) {
          // 두 번 톡톡 → ohs 대시보드로 장난치러
          if (single) clearTimeout(single);
          single = null;
          lastTap = 0;
          prankRef.current();
        } else {
          // 한 번 → 띵! (두 번째 탭을 잠깐 기다린 뒤)
          lastTap = Date.now();
          single = setTimeout(() => {
            single = null;
            knockRef.current();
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
  // 가려진 칸들의 자리 [왼, 위, 오른, 아래] (오버레이 좌표)
  const coverBoxes = origin
    ? covers.map(r => [
        r.x - origin.x - COVER_PAD - SPRITE_W,
        r.y - origin.y - COVER_PAD - SPRITE_H,
        r.x - origin.x + r.w + COVER_PAD,
        r.y - origin.y + r.h + COVER_BUBBLE,
      ])
    : [];
  const moverStyle = useAnimatedStyle(() => {
    // 날아서 지나갈 때도 마을 위에는 그리지 않는다 — 화면 밖으로 빼야 터치도 가로채지 않는다
    const covered = coverBoxes.some(
      b => x.value > b[0] && x.value < b[2] && y.value > b[1] && y.value < b[3],
    );
    return { transform: [{ translateX: x.value }, { translateY: covered ? -10000 : y.value }] };
  });
  const floatStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: -bob.value * 4 * (1 - sink.value) + sink.value * 6 },
      { rotate: `${rot.value + lean.value}deg` },
    ],
  }));
  const flipStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: face.value }] }));
  const hemA = useAnimatedStyle(() => ({ opacity: hem.value < 0.5 ? 1 : 0 }));
  const hemB = useAnimatedStyle(() => ({ opacity: hem.value < 0.5 ? 0 : 1 }));
  // 호버 에너지 — 몸이 뜰수록 옅고 넓게, 이동 방향 반대로 끌린다
  const glowStyle = useAnimatedStyle(() => {
    const lift = bob.value * (1 - sink.value);
    return {
      opacity: thrust.value * (0.5 - lift * 0.18) + 0.04,
      transform: [
        { translateX: -(lean.value + rot.value * 0.2) * 0.5 },
        { scaleX: 0.62 + thrust.value * 0.25 + lift * 0.12 + sink.value * 0.25 },
        { scaleY: 0.8 + thrust.value * 0.3 },
      ],
    };
  });
  const coreStyle = useAnimatedStyle(() => ({
    opacity: thrust.value * 0.7 * (0.75 + 0.25 * (1 - bob.value)),
    transform: [{ translateX: -lean.value * 0.4 }, { scaleX: 0.5 + thrust.value * 0.3 }],
  }));

  const eyes =
    mode === 'down'
      ? EYES_X
      : mode === 'rest'
      ? EYES_CLOSED
      : prop === 'book'
      ? EYES_DOWN
      : EYES_OPEN;
  // 비 오는 날엔 늘 우산을 쓴다 (띵! 하고 뒤집혔을 땐 놓친다)
  const umbrella = kind === 'rain' && mode !== 'down';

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
            // 점은 스프라이트 밑단 기준이라 반 폭을 빼고 견준다
            coverBoxes.some(
              b =>
                pt.x - SPRITE_W / 2 > b[0] &&
                pt.x - SPRITE_W / 2 < b[2] &&
                pt.y - SPRITE_H > b[1] &&
                pt.y - SPRITE_H < b[3],
            ) ? null : (
              <TrailDot key={i} pt={pt} index={i} progress={tp} />
            ),
          )}
        </View>
      )}
      {/* 쌓인 눈으로 빚어 둔 눈사람·눈토끼 */}
      {/* 눈이 그치면(비·계절 변화) 눈 조각도 녹아 사라진다 */}
      {ready && !hidden && kind === 'snow' && sculpts.map(sc => <Sculpt key={sc.key} spec={sc} />)}
      {ready && !hidden && (
        <Animated.View style={[styles.mover, moverStyle]} pointerEvents="box-none">
          <View style={styles.hover} pointerEvents="none">
            <Animated.View style={[styles.glow, glowStyle]} />
            <Animated.View style={[styles.glowCore, coreStyle]} />
            {[0, 1, 2, 3].map(i => (
              <EnergyMote key={i} index={i} flow={flow} thrust={thrust} lean={lean} />
            ))}
          </View>

          {bubble ? (
            <Animated.View
              key={bubble}
              entering={bubbleIn}
              exiting={FadeOut.duration(150)}
              style={[styles.bubbleSlot, umbrella && styles.bubbleSlotHigh]}
              pointerEvents="none"
            >
              <View style={[styles.bubble, mode === 'down' && styles.bubbleDing]}>
                <Text
                  numberOfLines={1}
                  style={[styles.bubbleText, mode === 'down' && styles.bubbleDingText]}
                >
                  {bubble}
                </Text>
                <View style={[styles.tail, mode === 'down' && styles.tailDing]} />
              </View>
            </Animated.View>
          ) : null}

          {mode === 'down' && (
            <Animated.Text entering={ZoomIn} style={styles.stars} pointerEvents="none">
              ✦ ✧ ✦
            </Animated.Text>
          )}

          <View {...pan.panHandlers} hitSlop={12}>
            <Animated.View style={[styles.sprite, floatStyle]}>
              {umbrella && <Umbrella />}
              <Animated.View style={[StyleSheet.absoluteFill, flipStyle]}>
                <SpriteBody />
                <Eyes pts={eyes} />
                <Animated.View style={[StyleSheet.absoluteFill, hemA]}>
                  <PixelRow row={HEM_A} y={HEM_Y} />
                </Animated.View>
                <Animated.View style={[StyleSheet.absoluteFill, hemB]}>
                  <PixelRow row={HEM_B} y={HEM_Y} />
                </Animated.View>
              </Animated.View>
              {prop === 'book' && <Book />}
              {prop === 'potato' && <SweetPotato />}
            </Animated.View>
          </View>

          {/* 빗자루는 몸 앞에 그려야 가려지지 않는다 */}
          {mode === 'clean' && <Broom face={face} flow={flow} kind={kind} />}
          {prop === 'snowball' && (
            <SnowBall face={face} flow={flow} size={ball} boxW={SPRITE_W} boxH={SPRITE_H} />
          )}
          {(prop === 'fire' || prop === 'potato') && (
            <Campfire flow={flow} small={prop === 'potato'} />
          )}
          {fx?.type === 'splash' && <Splash key={fx.key} />}
          {fx?.type === 'throw' && <SnowThrow key={fx.key} dir={fx.dir} />}
        </Animated.View>
      )}
    </View>
  );
}

export default memo(RoamingCritter);

const styles = StyleSheet.create({
  mover: { position: 'absolute', left: 0, top: 0, width: SPRITE_W, alignItems: 'center' },
  sprite: { width: SPRITE_W, height: SPRITE_H },
  trailDot: {
    position: 'absolute',
    width: 3,
    height: 3,
    borderRadius: 1,
    backgroundColor: '#C9A7FF',
  },
  hover: {
    position: 'absolute',
    top: SPRITE_H - 2,
    width: SPRITE_W,
    height: 28,
    alignItems: 'center',
  },
  glow: {
    position: 'absolute',
    top: 6,
    width: SPRITE_W - 4,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#9FD3FF',
  },
  glowCore: {
    position: 'absolute',
    top: 8,
    width: SPRITE_W - 18,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E8F6FF',
  },
  mote: { position: 'absolute', top: 2, width: P, height: P, backgroundColor: '#BDE3FF' },
  bubbleSlot: {
    position: 'absolute',
    bottom: SPRITE_H + 8,
    left: (SPRITE_W - 160) / 2,
    width: 160,
    alignItems: 'center',
  },
  // 우산을 썼을 땐 말풍선을 우산 위로
  bubbleSlotHigh: { bottom: SPRITE_H + 8 + UMBRELLA_RISE },
  bubble: {
    minWidth: 30,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 2, // 도트 느낌의 각진 말풍선
    borderWidth: 2,
    borderColor: PALETTE.o,
    backgroundColor: COLORS.white,
    alignItems: 'center',
  },
  bubbleDing: { backgroundColor: COLORS.warning },
  bubbleText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  bubbleDingText: { color: COLORS.white, fontSize: 11 },
  tail: {
    position: 'absolute',
    bottom: -6,
    width: 6,
    height: 4,
    backgroundColor: PALETTE.o,
  },
  tailDing: { backgroundColor: PALETTE.o },
  broomBox: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: SPRITE_W,
    height: SPRITE_H,
  },
  // 솔 끝이 스프라이트 밑단 바로 아래(바닥)에 닿게, 몸 앞쪽에 둔다
  broomArm: {
    position: 'absolute',
    left: SPRITE_W - BROOM_W / 2 + 2,
    top: SPRITE_H - BROOM_H + 6,
    width: BROOM_W,
    height: BROOM_H,
  },
  puffs: {
    position: 'absolute',
    left: SPRITE_W + BROOM_W / 2,
    top: SPRITE_H + 2,
    width: 1,
    height: 1,
  },
  puff: { position: 'absolute', width: 3, height: 3 },
  stars: {
    position: 'absolute',
    bottom: SPRITE_H + 30,
    fontSize: 9,
    color: '#FFE27A',
    letterSpacing: 1,
  },
});

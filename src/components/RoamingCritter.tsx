import React, { memo, useEffect, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';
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
  cleanSection,
  dustLevel,
  markVisited,
  SectionRect,
  sectionRects,
} from '@/utils/sectionRects';
import { LIVE_LINK_SECTION, useCrossLinkStore } from '@/store/useCrossLinkStore';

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

type Mode = 'idle' | 'move' | 'rest' | 'talk' | 'down' | 'clean' | 'held';

const GRAB_TALK = ['!!@#', '@#$!', '?!?!', '&%!!'];
const DROP_TALK = ['?@#', '♪', '#!?', '…?'];
/** 모드별 호버 에너지 세기 */
const THRUST: Record<Mode, number> = {
  idle: 0.6,
  move: 1,
  rest: 0.25,
  talk: 0.7,
  down: 0,
  clean: 1,
  held: 1.35,
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const CLEAN_TALK = ['#$%!', '@#*~', '!%&@', '*@#$!'];
/** 이 이상 쌓여 있으면 도착하자마자 청소한다 */
const DUSTY = 0.15;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

interface Origin {
  x: number;
  y: number;
}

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
 * 누르면 "띵!" 하고 뒤집혀 떨어졌다가 투덜대며 일어난다.
 */
function RoamingCritter({ hidden = false }: { hidden?: boolean }) {
  const rootRef = useRef<View>(null);
  const originRef = useRef<Origin | null>(null);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>('idle');
  const [bubble, setBubble] = useState<string | null>(null);
  const hiddenRef = useRef(hidden);
  useEffect(() => {
    hiddenRef.current = hidden;
  }, [hidden]);
  const knockRef = useRef<() => void>(() => {});
  const grabRef = useRef<() => void>(() => {});
  const dragRef = useRef<(dx: number, dy: number, vx: number) => void>(() => {});
  const dropRef = useRef<() => void>(() => {});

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
    rootRef.current?.measureInWindow((ox, oy) => {
      originRef.current = { x: ox, y: oy };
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

    const settle = (ms: [number, number] = [500, 1500]) => {
      setBubble(null);
      setMode('idle');
      later(next, rand(ms[0], ms[1]));
    };

    // 바닥을 좌우로 오가며 쓸기
    const sweep = (passes: number, after: () => void) => {
      const g = groundFor(section);
      if (!g || passes === 0) return after();
      const tx = pos.x < (g.minX + g.maxX) / 2 ? g.maxX : g.minX;
      rot.set(
        withRepeat(
          withSequence(withTiming(-12, { duration: 140 }), withTiming(12, { duration: 140 })),
          -1,
          true,
        ),
      );
      moveTo(tx, g.y, Math.max(700, (Math.abs(tx - pos.x) / 220) * 1000), () =>
        sweep(passes - 1, after),
      );
    };

    const clean = () => {
      const g = groundFor(section);
      if (!g || section == null) return settle();
      const passes = 3;
      const estimate = passes * Math.max(700, ((g.maxX - g.minX) / 220) * 1000) + 300;
      setMode('clean');
      setBubble(pick(CLEAN_TALK));
      cleanSection(section, estimate);
      later(() => setBubble(null), 1600);
      sweep(passes, () => {
        cancelAnimation(rot);
        rot.set(withSpring(0, { damping: 10 }));
        setBubble('✧!✧');
        later(() => settle([800, 1600]), 1300);
      });
    };

    const next = () => {
      if (down || scene) return;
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
      if (section != null) {
        if (dustLevel(section) >= DUSTY) return clean();
        markVisited(section);
      }
      const r = Math.random();

      // 오래 비워 둔(꽃잎이 쌓인) 섹션이 있으면 그쪽으로 더 자주 날아간다
      const others = list.filter(([k]) => k !== section);
      const dusty = others.filter(([k]) => dustLevel(k) >= DUSTY);
      if (others.length > 0 && (r < 0.2 || (dusty.length > 0 && r < 0.35))) {
        // 다른 섹션으로 날아가기
        const [id] = dusty.length > 0 && Math.random() < 0.7 ? pick(dusty) : pick(others);
        const tg = groundFor(id)!;
        const tx = rand(tg.minX, tg.maxX);
        const dist = Math.hypot(tx - pos.x, tg.y - pos.y);
        section = id;
        setMode('move');
        setBubble(Math.random() < 0.6 ? pick(TRAVEL_TALK) : null);
        travelTo(tx, tg.y, Math.min(5000, Math.max(1500, (dist / 150) * 1000)), () =>
          dustLevel(id) >= DUSTY ? clean() : settle(),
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
    let held = false;
    let grabStart = { x: 0, y: 0 };
    let scene = false;
    const GUEST_GAP = 74;

    const summon = () => {
      const g = groundFor(LIVE_LINK_SECTION);
      if (!g || held || down || hiddenRef.current) {
        useCrossLinkStore.getState().abort();
        return;
      }
      scene = true;
      stopTravel();
      if (timer) clearTimeout(timer);
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(rot);
      rot.set(withSpring(0, { damping: 10 }));
      sink.set(withSpring(0, { damping: 10 }));
      pos = { x: x.get(), y: y.get() };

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
        summon();
        return;
      }
      if (!scene) return;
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
      if (st.phase === 'idle') {
        scene = false;
        markVisited(LIVE_LINK_SECTION);
        settle([900, 1600]);
      }
    });

    // 누르면 띵! 하고 뒤집혀 떨어진다
    knockRef.current = () => {
      if (down || scene) return;
      down = true;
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
      if (down || held || scene) return;
      held = true;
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
        if (dustLevel(target) >= DUSTY) return clean();
        setBubble(pick(DROP_TALK));
        later(() => settle([600, 1400]), 1200);
      }, dur);
    };

    if (useCrossLinkStore.getState().phase === 'summon') summon();
    else later(next, 2200);
    return () => {
      if (timer) clearTimeout(timer);
      unsubCross();
    };
  }, [ready, x, y, rot, lean, sink, face, curve, tp, onCurve]);

  // 살짝 탭 → 띵!, 끌면 → 잡아서 옮기기
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() => {
    let grabbed = false;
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
        if (grabbed) dropRef.current();
        else knockRef.current();
        grabbed = false;
      },
      onPanResponderTerminate: () => {
        if (grabbed) dropRef.current();
        grabbed = false;
      },
    });
  });

  // ── 스타일 ─────────────────────────────────────────────────────────────────
  const moverStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }],
  }));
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

  const eyes = mode === 'down' ? EYES_X : mode === 'rest' ? EYES_CLOSED : EYES_OPEN;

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
          {trail.pts.map((pt, i) => (
            <TrailDot key={i} pt={pt} index={i} progress={tp} />
          ))}
        </View>
      )}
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
              entering={ZoomIn.springify().damping(12)}
              exiting={FadeOut.duration(150)}
              style={styles.bubbleSlot}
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

          {mode === 'clean' && (
            <Animated.Text
              entering={ZoomIn}
              exiting={FadeOut.duration(150)}
              style={styles.broom}
              pointerEvents="none"
            >
              🧹
            </Animated.Text>
          )}

          <View {...pan.panHandlers} hitSlop={12}>
            <Animated.View style={[styles.sprite, floatStyle]} renderToHardwareTextureAndroid>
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
            </Animated.View>
          </View>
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
  broom: {
    position: 'absolute',
    top: SPRITE_H - 18,
    right: -16,
    fontSize: 18,
    transform: [{ rotate: '-20deg' }],
  },
  stars: {
    position: 'absolute',
    bottom: SPRITE_H + 30,
    fontSize: 9,
    color: '#FFE27A',
    letterSpacing: 1,
  },
});

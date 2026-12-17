import React, { memo, useEffect } from 'react';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, FONTS } from '@/theme';
import { ARRIVE_MS, CrossPhase, Spot, useCrossLinkStore } from '@/store/useCrossLinkStore';

// ── ohs 의 후드 캐릭터 (찾아온 홀로그램) ────────────────────────────────────
// ohs 대시보드에서 사는 후드 홀로그램을 그대로 옮겨 그린다.
// 후드 그림자 속에서 네온 초록 눈만 빛나고, 아래 투사기에서 옅은 빛이 올라온다.

const P = 3;
export const SPRITE_W = 16 * P;
export const SPRITE_H = 16 * P;
const SCREEN_W = Dimensions.get('window').width;
const BEAM_H = 16;

const BODY = [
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
// 후드 끈
const STRINGS: [number, number][] = [
  [5, 12],
  [10, 12],
  [5, 13],
  [10, 13],
  [5, 14],
  [10, 14],
];
const EYE_ROW = 8;
const EYES_X = [5, 9];

const NEON = '#39ff14';
const PALETTE: Record<string, string> = {
  o: NEON,
  k: 'rgba(0, 200, 80, 0.38)',
  h: 'rgba(140, 255, 180, 0.75)',
  d: 'rgba(0, 80, 35, 0.6)',
  f: 'rgba(0, 6, 2, 0.96)',
  v: 'rgba(0, 34, 14, 0.92)',
  s: '#b8ffd0',
};

function PixelRow({ row, y, color }: { row: string; y: number; color?: string }) {
  const runs: React.ReactNode[] = [];
  let i = 0;
  while (i < row.length) {
    const ch = row[i];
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

const Body = memo(function Body() {
  return (
    <>
      {BODY.map((r, y) => (
        <PixelRow key={y} row={r} y={y} />
      ))}
      {STRINGS.map(([x, y]) => (
        <View
          key={`${x}-${y}`}
          style={{
            position: 'absolute',
            left: x * P,
            top: y * P,
            width: P,
            height: P,
            backgroundColor: PALETTE.s,
          }}
        />
      ))}
    </>
  );
});

/** 색 분리 잔상 — 홀로그램이 지직일 때만 비친다 */
const GhostBody = memo(function GhostBody({ color }: { color: string }) {
  return (
    <>
      {BODY.map((r, y) => (
        <PixelRow key={y} row={r} y={y} color={color} />
      ))}
    </>
  );
});

function rnd(k: number, salt: number): number {
  'worklet';
  const v = Math.sin(k * 12.9898 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

// ── 패킷 전송 ────────────────────────────────────────────────────────────────

const PACKETS = 9;
const PACKET_MS = 420;
const PACKET_GAP = 45;

function Packet({ from, to, i }: { from: Spot; to: Spot; i: number }) {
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
      { translateX: (to.x - from.x) * t.value },
      { translateY: (to.y - from.y) * t.value },
      { scaleX: 1 + Math.sin(Math.PI * t.value) * 2 },
    ],
  }));
  const big = i % 3 === 0;
  return (
    <Animated.View
      style={[
        styles.packet,
        big && styles.packetBig,
        { left: from.x - 2, top: from.y - 2 + ((i % 3) - 1) * 4 },
        { backgroundColor: i % 2 ? NEON : '#C77DFF' },
        style,
      ]}
    />
  );
}

export function PacketStream({ from, to }: { from: Spot; to: Spot }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {Array.from({ length: PACKETS }, (_, i) => (
        <Packet key={i} from={from} to={to} i={i} />
      ))}
    </View>
  );
}

// ── 두 펫을 잇는 링크 ────────────────────────────────────────────────────────
// 점선 위로 말하는 쪽에서 듣는 쪽으로 데이터 점이 흘러간다.

const LINK_DOTS = 9;

function LinkDot({
  i,
  w,
  flow,
  dir,
}: {
  i: number;
  w: number;
  flow: SharedValue<number>;
  dir: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const u = i / (LINK_DOTS - 1);
    const pos = dir.value > 0 ? u : 1 - u;
    const d = Math.abs(((flow.value - pos + 1.5) % 1) - 0.5);
    const hot = Math.max(0, 1 - d * 6);
    return {
      opacity: 0.25 + hot * 0.75,
      transform: [{ scale: 1 + hot * 0.8 }],
    };
  });
  return <Animated.View style={[styles.linkDot, { left: (i / (LINK_DOTS - 1)) * w }, style]} />;
}

function LinkLine({ host, guest, who }: { host: Spot; guest: Spot; who: 'host' | 'guest' | null }) {
  const flow = useSharedValue(0);
  const dir = useSharedValue(1);
  useEffect(() => {
    flow.set(withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1, false));
  }, [flow]);
  useEffect(() => {
    dir.set(who === 'guest' ? -1 : 1);
  }, [who, dir]);
  const x0 = Math.min(host.x, guest.x) + SPRITE_W - 4;
  const x1 = Math.max(host.x, guest.x) + 4;
  const y = (host.y + guest.y) / 2 + SPRITE_H * 0.55;
  if (x1 - x0 < 8) return null;
  return (
    <Animated.View
      entering={FadeIn.duration(250)}
      exiting={FadeOut.duration(200)}
      style={[styles.link, { left: x0, top: y, width: x1 - x0 }]}
      pointerEvents="none"
    >
      {Array.from({ length: LINK_DOTS }, (_, i) => (
        <LinkDot key={i} i={i} w={x1 - x0} flow={flow} dir={dir} />
      ))}
      <Text style={styles.linkTag}>♡</Text>
    </Animated.View>
  );
}

// ── 손님 본체 ────────────────────────────────────────────────────────────────

export function Guest({
  phase,
  spot,
  line,
}: {
  phase: CrossPhase;
  spot: Spot;
  line: string | null;
}) {
  const warp = useSharedValue(1);
  const bob = useSharedValue(0);
  const clk = useSharedValue(0);
  const rot = useSharedValue(0);

  useEffect(() => {
    bob.set(
      withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
    clk.set(withRepeat(withTiming(1, { duration: 6000, easing: Easing.linear }), -1, false));
  }, [bob, clk]);

  useEffect(() => {
    if (phase === 'arrive') {
      // 패킷이 도착할 즈음 빛줄기에서 몸이 펴진다
      warp.set(1);
      warp.set(
        withDelay(
          ARRIVE_MS - 520,
          withTiming(0, { duration: 520, easing: Easing.out(Easing.quad) }),
        ),
      );
    } else if (phase === 'leave') {
      warp.set(withTiming(1, { duration: 420, easing: Easing.in(Easing.quad) }));
    } else if (phase === 'talk') {
      warp.set(withTiming(0, { duration: 120 }));
    }
  }, [phase, warp]);

  useEffect(() => {
    if (!line) return;
    rot.set(
      withSequence(
        withTiming(-9, { duration: 90 }),
        withTiming(9, { duration: 120 }),
        withTiming(0, { duration: 100 }),
      ),
    );
  }, [line, rot]);

  const floatStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -bob.value * 4 }, { rotate: `${rot.value}deg` }],
  }));
  // 홀로그램 깜빡임 — 대체로 은은하고 가끔 지직
  const warpStyle = useAnimatedStyle(() => {
    const k = Math.floor(clk.value * 180);
    const flick = rnd(k, 3) < 0.07 ? 0.5 : 0.84 + rnd(k, 4) * 0.14;
    return {
      opacity: (1 - warp.value) * flick,
      transform: [
        { scaleX: 1 - warp.value * 0.9 },
        { scaleY: 1 + warp.value * 0.5 },
        { translateX: rnd(k, 5) < 0.05 ? (rnd(k, 6) - 0.5) * 7 : 0 },
      ],
    };
  });
  const ghostA = useAnimatedStyle(() => {
    const k = Math.floor(clk.value * 180);
    const on = rnd(k, 2) < 0.08;
    return { opacity: on ? 0.55 : 0.1, transform: [{ translateX: on ? -3 : -1 }] };
  });
  const ghostB = useAnimatedStyle(() => {
    const k = Math.floor(clk.value * 180);
    const on = rnd(k, 2) < 0.08;
    return { opacity: on ? 0.55 : 0.1, transform: [{ translateX: on ? 3 : 1 }] };
  });
  // 후드 그림자 속 네온 눈 — 호스트(왼쪽)를 바라본다
  const eyeStyle = useAnimatedStyle(() => ({
    opacity: 0.88 + 0.12 * Math.sin(clk.value * Math.PI * 2 * 4),
    transform: [{ translateX: -0.7 * P }],
  }));
  const buildLine = useAnimatedStyle(() => ({
    opacity: warp.value > 0.02 && warp.value < 0.98 ? 1 : 0,
    transform: [{ translateY: (1 - warp.value) * SPRITE_H }],
  }));
  const scanStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (clk.value * 60) % 4 }],
  }));
  const beamStyle = useAnimatedStyle(() => ({
    opacity: (1 - warp.value) * (0.6 + 0.4 * (1 - bob.value)),
  }));

  return (
    <View
      style={[styles.mover, { transform: [{ translateX: spot.x }, { translateY: spot.y }] }]}
      pointerEvents="none"
    >
      <Animated.View style={[styles.beam, beamStyle]}>
        {[0, 1, 2, 3, 4].map(i => {
          const w = 14 + (SPRITE_W - 18) * (1 - i / 4);
          return (
            <View
              key={i}
              style={[
                styles.beamRow,
                { top: (i * BEAM_H) / 5, width: w, left: (SPRITE_W - w) / 2 },
              ]}
            />
          );
        })}
        <View style={styles.emitter} />
      </Animated.View>
      {line ? (
        <Animated.View
          key={line}
          entering={FadeIn.duration(160)}
          exiting={FadeOut.duration(140)}
          style={styles.bubbleSlot}
        >
          <View style={styles.bubble}>
            <Text numberOfLines={1} style={styles.bubbleText}>
              {line}
            </Text>
          </View>
        </Animated.View>
      ) : null}
      <Animated.View style={[styles.sprite, floatStyle]}>
        <Animated.View style={[StyleSheet.absoluteFill, warpStyle]}>
          <Animated.View style={[StyleSheet.absoluteFill, ghostA]}>
            <GhostBody color="rgba(255, 40, 120, 0.7)" />
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, ghostB]}>
            <GhostBody color="rgba(0, 220, 255, 0.7)" />
          </Animated.View>
          <Body />
          <Animated.View style={[StyleSheet.absoluteFill, eyeStyle]}>
            {EYES_X.map(ex => (
              <React.Fragment key={ex}>
                <View style={[styles.eyeHalo, { left: ex * P - 4, top: EYE_ROW * P - 4 }]} />
                <View style={[styles.eyeCore, { left: ex * P, top: EYE_ROW * P }]} />
              </React.Fragment>
            ))}
          </Animated.View>
          <View style={styles.scanClip}>
            <Animated.View style={scanStyle}>
              {Array.from({ length: 13 }, (_, i) => (
                <View key={i} style={styles.scanLine} />
              ))}
            </Animated.View>
          </View>
        </Animated.View>
        <Animated.View style={[styles.buildLine, buildLine]} />
      </Animated.View>
      {phase === 'talk' && (
        <Animated.Text entering={FadeIn.duration(300)} style={styles.tag}>
          {'ohs.pet'}
        </Animated.Text>
      )}
    </View>
  );
}

/**
 * 크로스 매치가 새로 써질 때 ohs 대시보드에서 찾아오는 후드 홀로그램.
 * 몽글이 옆에 나타나 링크로 연결되고, 크로스 매치 얘기를 나누며 함께 쓴 뒤 돌아간다.
 */
function CrossLinkGuest({ hidden = false }: { hidden?: boolean }) {
  const phase = useCrossLinkStore(s => s.phase);
  const key = useCrossLinkStore(s => s.key);
  const host = useCrossLinkStore(s => s.host);
  const guest = useCrossLinkStore(s => s.guest);
  const line = useCrossLinkStore(s => s.line);

  if (hidden || phase === 'idle' || phase === 'summon' || !guest || !host) return null;

  const center = { x: guest.x + SPRITE_W / 2, y: guest.y + SPRITE_H / 2 };
  // ohs 의 대시보드 쪽(화면 오른쪽 바깥)에서 건너오고 그쪽으로 돌아간다
  const edge = { x: SCREEN_W + 20, y: center.y - 30 };
  const speaking = phase === 'talk' ? line?.who ?? null : null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {phase === 'arrive' && <PacketStream key={`in-${key}`} from={edge} to={center} />}
      {phase === 'leave' && <PacketStream key={`out-${key}`} from={center} to={edge} />}
      {phase === 'talk' && <LinkLine host={host} guest={guest} who={speaking} />}
      <Guest phase={phase} spot={guest} line={speaking === 'guest' ? line!.text : null} />
    </View>
  );
}

export default memo(CrossLinkGuest);

const styles = StyleSheet.create({
  mover: { position: 'absolute', left: 0, top: 0, width: SPRITE_W, alignItems: 'center' },
  sprite: { width: SPRITE_W, height: SPRITE_H },
  packet: { position: 'absolute', width: 4, height: 4 },
  packetBig: { width: 6, height: 6 },
  scanClip: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  scanLine: { height: 1, marginBottom: 3, backgroundColor: 'rgba(0, 0, 0, 0.35)' },
  buildLine: {
    position: 'absolute',
    top: -1,
    left: -6,
    right: -6,
    height: 2,
    backgroundColor: NEON,
  },
  beam: {
    position: 'absolute',
    top: SPRITE_H - 4,
    width: SPRITE_W,
    height: BEAM_H + 8,
  },
  beamRow: {
    position: 'absolute',
    height: 1.5,
    backgroundColor: NEON,
    opacity: 0.16,
  },
  emitter: {
    position: 'absolute',
    top: BEAM_H,
    left: (SPRITE_W - 20) / 2,
    width: 20,
    height: 4,
    borderRadius: 2,
    backgroundColor: NEON,
    shadowColor: NEON,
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
    shadowColor: NEON,
    shadowOpacity: 1,
    shadowRadius: 4,
  },
  link: { position: 'absolute', height: 8, marginTop: -4, justifyContent: 'center' },
  linkDot: {
    position: 'absolute',
    top: 2,
    width: 4,
    height: 4,
    marginLeft: -2,
    borderRadius: 2,
    backgroundColor: COLORS.primaryLighter,
  },
  linkTag: {
    position: 'absolute',
    alignSelf: 'center',
    top: -16,
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '900',
    color: COLORS.primaryLighter,
  },
  tag: {
    position: 'absolute',
    top: SPRITE_H + 12,
    fontFamily: FONTS.mono,
    fontSize: 9,
    fontWeight: '800',
    color: NEON,
    letterSpacing: 1,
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
    borderColor: NEON,
    backgroundColor: 'rgba(0, 10, 4, 0.92)',
    alignItems: 'center',
  },
  bubbleText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '800',
    color: NEON,
  },
});

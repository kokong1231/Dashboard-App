import React, { memo, useEffect } from 'react';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  SharedValue,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, FONTS } from '@/theme';
import { ARRIVE_MS, CrossPhase, Spot, useCrossLinkStore } from '@/store/useCrossLinkStore';
import { startAmbient } from '@/utils/ambient';

// ── jin 의 몽글이 (전송돼 온 사본) ───────────────────────────────────────────
// jin 대시보드에서 사는 우주 헬멧 몽글이를 그대로 옮겨 그리고,
// 데이터로 건너온 손님이라 주사선과 옅은 깜빡임을 얹는다.

const P = 3;
export const SPRITE_W = 16 * P;
export const SPRITE_H = 16 * P;
const SCREEN_W = Dimensions.get('window').width;

export const BODY = [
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
export const HEM_A = '.oo..oo..oo..oo.';
export const HEM_B = '...oo..oo..oo...';
export const HEM_Y = 15;
export const EYES: [number, number][] = [
  [5, 7],
  [5, 8],
  [10, 7],
  [10, 8],
];

export const PALETTE: Record<string, string> = {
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

const Body = memo(function Body() {
  return (
    <>
      {BODY.map((r, y) => (
        <PixelRow key={y} row={r} y={y} />
      ))}
      {EYES.map(([x, y]) => (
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
        { backgroundColor: i % 2 ? PALETTE.b : COLORS.cyan },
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
    return startAmbient(
      flow,
      withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1, false),
    );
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
      <Text style={styles.linkTag}>⇄</Text>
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
  const hem = useSharedValue(0);
  const clk = useSharedValue(0);
  const rot = useSharedValue(0);

  useEffect(() => {
    startAmbient(
      bob,
      withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
    startAmbient(
      hem,
      withRepeat(withTiming(1, { duration: 420, easing: Easing.linear }), -1, true),
    );
    startAmbient(
      clk,
      withRepeat(withTiming(1, { duration: 6000, easing: Easing.linear }), -1, false),
    );
    return () => [bob, hem, clk].forEach(cancelAnimation);
  }, [bob, hem, clk]);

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
  // jin 쪽을 바라보는 사본 (호스트가 왼쪽에 있으니 왼쪽을 본다)
  const warpStyle = useAnimatedStyle(() => {
    const k = Math.floor(clk.value * 180);
    const flick = rnd(k, 3) < 0.06 ? 0.55 : 0.9 + rnd(k, 4) * 0.1;
    return {
      opacity: (1 - warp.value) * flick,
      transform: [
        { scaleX: -(1 - warp.value * 0.9) },
        { scaleY: 1 + warp.value * 0.5 },
        { translateX: rnd(k, 5) < 0.04 ? (rnd(k, 6) - 0.5) * 6 : 0 },
      ],
    };
  });
  const buildLine = useAnimatedStyle(() => ({
    opacity: warp.value > 0.02 && warp.value < 0.98 ? 1 : 0,
    transform: [{ translateY: (1 - warp.value) * SPRITE_H }],
  }));
  const hemA = useAnimatedStyle(() => ({ opacity: hem.value < 0.5 ? 1 : 0 }));
  const hemB = useAnimatedStyle(() => ({ opacity: hem.value < 0.5 ? 0 : 1 }));
  const scanStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (clk.value * 60) % 4 }],
  }));
  const glowStyle = useAnimatedStyle(() => ({
    opacity: (1 - warp.value) * (0.45 - bob.value * 0.15),
    transform: [{ scaleX: 0.75 + bob.value * 0.12 }],
  }));

  return (
    <View
      style={[styles.mover, { transform: [{ translateX: spot.x }, { translateY: spot.y }] }]}
      pointerEvents="none"
    >
      <Animated.View style={[styles.glow, glowStyle]} />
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
          <Body />
          <Animated.View style={[StyleSheet.absoluteFill, hemA]}>
            <PixelRow row={HEM_A} y={HEM_Y} />
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, hemB]}>
            <PixelRow row={HEM_B} y={HEM_Y} />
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
          {'jin.pet'}
        </Animated.Text>
      )}
    </View>
  );
}

/**
 * 크로스 매치가 새로 써질 때 jin 대시보드에서 전송돼 오는 몽글이.
 * 후드 캐릭터 옆에 재조립돼 링크로 연결되고, 크로스 매치를 함께 읊은 뒤 다시 전송돼 돌아간다.
 */
function CrossLinkGuest({ hidden = false }: { hidden?: boolean }) {
  const phase = useCrossLinkStore(s => s.phase);
  const key = useCrossLinkStore(s => s.key);
  const host = useCrossLinkStore(s => s.host);
  const guest = useCrossLinkStore(s => s.guest);
  const line = useCrossLinkStore(s => s.line);

  if (hidden || phase === 'idle' || phase === 'summon' || !guest || !host) return null;

  const center = { x: guest.x + SPRITE_W / 2, y: guest.y + SPRITE_H / 2 };
  // jin 의 대시보드 쪽(화면 오른쪽 바깥)에서 들어오고 그쪽으로 돌아간다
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
  scanLine: { height: 1, marginBottom: 3, backgroundColor: 'rgba(0, 40, 60, 0.28)' },
  buildLine: {
    position: 'absolute',
    top: -1,
    left: -6,
    right: -6,
    height: 2,
    backgroundColor: COLORS.cyan,
  },
  glow: {
    position: 'absolute',
    top: SPRITE_H + 4,
    width: SPRITE_W - 6,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#9FD3FF',
  },
  link: { position: 'absolute', height: 8, marginTop: -4, justifyContent: 'center' },
  linkDot: {
    position: 'absolute',
    top: 2,
    width: 4,
    height: 4,
    marginLeft: -2,
    backgroundColor: COLORS.cyan,
  },
  linkTag: {
    position: 'absolute',
    alignSelf: 'center',
    top: -16,
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '900',
    color: COLORS.cyan,
  },
  tag: {
    position: 'absolute',
    top: SPRITE_H + 12,
    fontFamily: FONTS.mono,
    fontSize: 9,
    fontWeight: '800',
    color: PALETTE.b,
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
    borderRadius: 2,
    borderWidth: 2,
    borderColor: PALETTE.o,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
  },
  bubbleText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '800',
    color: '#4A1580',
  },
});

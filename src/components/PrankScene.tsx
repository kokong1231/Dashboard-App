import React, { memo, useEffect, useMemo } from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  SharedValue,
  cancelAnimation,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { FONTS } from '@/theme';
import { IDENTITY_TRANSFORM, PrankScene, SceneLayer, ScenePattern } from '@/prank/prankTypes';

// ── Claude 가 조합한 장면 그리기 ─────────────────────────────────────────────
// amt(0→1) 로 장면이 차례대로(delay 순) 펼쳐지고, 수습할 땐 거꾸로 하나씩 걷힌다.
// 등장은 amt 에서 바로 계산하고, 반복 움직임은 공용 시계(clk) 하나로 돌린다.

const FONT = FONTS.sans;
const LOOP_MS = 2600;
const TAU = Math.PI * 2;
const RAINBOW = ['#FF5D5D', '#FFB84D', '#FFE84D', '#5DE88A', '#4DC3FF', '#B07CFF', '#FF5D5D'];
const RAINBOW_AT = RAINBOW.map((_, i) => i / (RAINBOW.length - 1));

function seeded(seed: number) {
  let s = (Math.abs(Math.floor(seed)) * 9301 + 49297) % 233280;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

const clamp01 = (v: number) => {
  'worklet';
  return v < 0 ? 0 : v > 1 ? 1 : v;
};

function useClock(on: boolean) {
  const clk = useSharedValue(0);
  useEffect(() => {
    if (!on) return;
    clk.set(withRepeat(withTiming(1, { duration: LOOP_MS, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(clk);
  }, [on, clk]);
  return clk;
}

// ── 섹션 내용물 비틀기 ───────────────────────────────────────────────────────

export function useSceneTransform(
  scene: PrankScene | null,
  amt: SharedValue<number>,
  w: number,
  h: number,
) {
  const T = scene?.transform ?? IDENTITY_TRANSFORM;
  const live = T.shake + T.wobble + T.breathe + T.flicker > 0;
  const clk = useClock(live);
  return useAnimatedStyle(() => {
    const a = amt.value;
    const t = clk.value * TAU;
    const sh = T.shake * a;
    const wb = T.wobble * a;
    const br = T.breathe * a;
    const off = Math.sin(t * 23) * Math.sin(t * 7) > 0.55 ? 1 : 0;
    const breath = 1 + Math.sin(t) * 0.05 * br;
    return {
      opacity: (1 - T.dim * a * 0.85) * (1 - T.flicker * a * off * 0.75),
      transform: [
        { perspective: 700 },
        { translateX: T.shiftX * w * a + Math.sin(t * 9) * 5 * sh },
        { translateY: T.shiftY * h * a + Math.cos(t * 7) * 3 * sh },
        { rotate: `${T.rotate * a + Math.sin(t * 5) * 2 * sh}deg` },
        { rotateX: `${T.rotateX * a}deg` },
        { rotateY: `${T.rotateY * a}deg` },
        { skewX: `${T.skewX * a + Math.sin(t) * 7 * wb}deg` },
        { skewY: `${T.skewY * a}deg` },
        { scaleX: (1 + (T.scaleX - 1) * a) * breath },
        { scaleY: (1 + (T.scaleY - 1) * a) * (1 + Math.sin(t * 2) * 0.05 * wb) * breath },
      ],
    };
  });
}

// ── 배경 셀로판 + 무늬 ───────────────────────────────────────────────────────

interface Piece {
  style: ViewStyle;
}

function patternPieces(p: ScenePattern, w: number, h: number, color2: string, seed: number) {
  const out: Piece[] = [];
  const diag = Math.sqrt(w * w + h * h);
  const r = seeded(seed + 101);
  switch (p) {
    case 'stripes': {
      const sp = Math.max(12, diag / 30);
      for (let y = -diag / 2; y < diag / 2; y += sp) {
        out.push({
          style: {
            left: w / 2 - diag / 2,
            top: h / 2 + y,
            width: diag,
            height: sp * 0.45,
            backgroundColor: color2,
            transform: [{ rotate: '-35deg' }],
          },
        });
      }
      break;
    }
    case 'scanlines': {
      const sp = Math.max(3, h / 60);
      for (let y = 0; y < h; y += sp) {
        out.push({ style: { left: 0, top: y, width: w, height: 1, backgroundColor: color2 } });
      }
      break;
    }
    case 'dots': {
      const sp = Math.max(14, Math.sqrt((w * h) / 110));
      const d = sp * 0.36;
      for (let y = sp / 2; y < h; y += sp) {
        for (let x = sp / 2 + ((y / sp) % 2) * (sp / 2); x < w; x += sp) {
          out.push({
            style: {
              left: x - d / 2,
              top: y - d / 2,
              width: d,
              height: d,
              borderRadius: d / 2,
              backgroundColor: color2,
            },
          });
        }
      }
      break;
    }
    case 'grid': {
      const sp = Math.max(16, Math.sqrt((w * h) / 60));
      for (let x = sp; x < w; x += sp) {
        out.push({ style: { left: x, top: 0, width: 1, height: h, backgroundColor: color2 } });
      }
      for (let y = sp; y < h; y += sp) {
        out.push({ style: { left: 0, top: y, width: w, height: 1, backgroundColor: color2 } });
      }
      break;
    }
    case 'checker': {
      const sp = Math.max(14, Math.sqrt((w * h) / 96));
      let i = 0;
      for (let y = 0; y < h; y += sp, i++) {
        let j = 0;
        for (let x = 0; x < w; x += sp, j++) {
          if ((i + j) % 2) continue;
          out.push({
            style: { left: x, top: y, width: sp, height: sp, backgroundColor: color2 },
          });
        }
      }
      break;
    }
    case 'rays': {
      const th = Math.max(4, diag * 0.05);
      for (let i = 0; i < 12; i++) {
        out.push({
          style: {
            left: w / 2 - diag / 2,
            top: h / 2 - th / 2,
            width: diag,
            height: th,
            backgroundColor: color2,
            transform: [{ rotate: `${i * 15}deg` }],
          },
        });
      }
      break;
    }
    case 'confetti': {
      const colors = [color2, '#FFD23F', '#4CC9F0', '#F72585', '#7CFF6B'];
      for (let i = 0; i < 36; i++) {
        const s = 3 + r() * 6;
        out.push({
          style: {
            left: r() * w,
            top: r() * h,
            width: s,
            height: s * (0.4 + r()),
            backgroundColor: colors[i % colors.length],
            transform: [{ rotate: `${r() * 180}deg` }],
          },
        });
      }
      break;
    }
    default:
      break;
  }
  return out;
}

const Backdrop = memo(function Backdrop({
  scene,
  amt,
  w,
  h,
  seed,
}: {
  scene: PrankScene;
  amt: SharedValue<number>;
  w: number;
  h: number;
  seed: number;
}) {
  const b = scene.backdrop;
  const pieces = useMemo(
    () => (b.opacity > 0 ? patternPieces(b.pattern, w, h, b.color2, seed) : []),
    [b.opacity, b.pattern, b.color2, w, h, seed],
  );
  const tint = useAnimatedStyle(() => ({ opacity: clamp01(amt.value * 1.4) * b.opacity }));
  const pat = useAnimatedStyle(() => ({
    opacity: clamp01(amt.value * 1.4 - 0.2) * Math.min(1, b.opacity + 0.25) * 0.6,
  }));
  if (b.opacity <= 0) return null;
  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: b.color }, tint]} />
      {pieces.length > 0 && (
        <Animated.View style={[StyleSheet.absoluteFill, pat]}>
          {pieces.map((pc, i) => (
            <View key={i} style={[styles.abs, pc.style]} />
          ))}
        </Animated.View>
      )}
    </>
  );
});

// ── 요소 그림 ────────────────────────────────────────────────────────────────

/** 같은 색이 이어지는 칸은 한 덩어리로 — 도트 그림 하나에 View 수십 개로 끝나게 */
function PixelArt({ L, s }: { L: SceneLayer; s: number }) {
  const runs = useMemo(() => {
    const rows = L.pixels;
    const cols = Math.max(1, ...rows.map(r => r.length));
    const cell = s / Math.max(cols, rows.length);
    const out: { x: number; y: number; w: number; c: string }[] = [];
    rows.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        const ch = row[x];
        let e = x + 1;
        while (e < row.length && row[e] === ch) e++;
        if (ch !== '.') {
          const idx = Number(ch) - 1;
          out.push({ x, y, w: e - x, c: L.palette[idx] ?? L.color });
        }
        x = e;
      }
    });
    return { out, cell, cols, rows: rows.length };
  }, [L.pixels, L.palette, L.color, s]);
  const { cell } = runs;
  return (
    <View style={{ width: runs.cols * cell, height: runs.rows * cell }}>
      {runs.out.map((r, i) => (
        <View
          key={i}
          style={[
            styles.abs,
            {
              left: r.x * cell,
              top: r.y * cell,
              // 이음매가 비치지 않게 살짝 겹친다
              width: r.w * cell + 0.6,
              height: cell + 0.6,
              backgroundColor: r.c,
            },
          ]}
        />
      ))}
    </View>
  );
}

/** 한 글자씩 타자 치듯 나타나는 글자 */
function TypeChar({
  ch,
  at,
  amt,
  style,
}: {
  ch: string;
  at: number;
  amt: SharedValue<number>;
  style: object;
}) {
  const st = useAnimatedStyle(() => ({ opacity: amt.value >= at ? 1 : 0 }));
  return <Animated.Text style={[style, st]}>{ch}</Animated.Text>;
}

function Words({
  text,
  style,
  typing,
  amt,
}: {
  text: string;
  style: object;
  typing: { from: number; to: number } | null;
  amt: SharedValue<number>;
}) {
  if (!typing) {
    return (
      <Text numberOfLines={1} style={style}>
        {text}
      </Text>
    );
  }
  const chars = Array.from(text);
  return (
    <View style={styles.row}>
      {chars.map((ch, i) => (
        <TypeChar
          key={i}
          ch={ch}
          amt={amt}
          style={style}
          at={typing.from + ((typing.to - typing.from) * (i + 1)) / (chars.length + 1)}
        />
      ))}
    </View>
  );
}

/** 글자 크기 — 요소 크기에 맞추되 섹션 폭을 넘지 않게 */
const fitFont = (s: number, text: string, maxW: number) =>
  Math.max(4, Math.min(s * 0.8, maxW / Math.max(1, Array.from(text).length * 0.95)));

function Body({
  L,
  s,
  w,
  amt,
  typing,
}: {
  L: SceneLayer;
  s: number;
  w: number;
  amt: SharedValue<number>;
  typing: { from: number; to: number } | null;
}) {
  switch (L.kind) {
    case 'emoji':
      return <Text style={{ fontSize: Math.max(5, s * 0.85) }}>{L.content || '✨'}</Text>;
    case 'text': {
      const fs = fitFont(s, L.content, w * 0.95);
      return (
        <Words
          text={L.content}
          amt={amt}
          typing={typing}
          style={[styles.text, { fontSize: fs, color: L.color }]}
        />
      );
    }
    case 'sign': {
      const fs = fitFont(s * 0.75, L.content, w * 0.8);
      return (
        <View style={styles.center}>
          <View
            style={[styles.signPost, { width: fs * 2.4, height: fs * 0.8, borderColor: L.color2 }]}
          />
          <View
            style={[
              styles.sign,
              {
                backgroundColor: L.color,
                borderColor: L.color2,
                paddingHorizontal: fs * 0.6,
                paddingVertical: fs * 0.3,
                borderRadius: fs * 0.25,
                borderWidth: Math.max(1, fs * 0.12),
              },
            ]}
          >
            <Words
              text={L.content}
              amt={amt}
              typing={typing}
              style={[styles.signText, { fontSize: fs, color: L.color2 }]}
            />
          </View>
        </View>
      );
    }
    case 'bubble': {
      const fs = fitFont(s * 0.7, L.content, w * 0.75);
      const tail = fs * 0.7;
      return (
        <View>
          <View
            style={[
              styles.bubble,
              {
                backgroundColor: L.color,
                paddingHorizontal: fs * 0.7,
                paddingVertical: fs * 0.4,
                borderRadius: fs * 0.9,
              },
            ]}
          >
            <Words
              text={L.content}
              amt={amt}
              typing={typing}
              style={[styles.signText, { fontSize: fs, color: L.color2 }]}
            />
          </View>
          <View
            style={[
              styles.abs,
              {
                left: fs * 0.9,
                bottom: -tail / 2.6,
                width: tail,
                height: tail,
                backgroundColor: L.color,
                transform: [{ rotate: '45deg' }],
              },
            ]}
          />
        </View>
      );
    }
    case 'tape': {
      const tw = Math.min(w * 1.3, Math.max(w * 0.35, w * L.size * 2));
      const th = Math.max(7, Math.min(s * 0.4, 40));
      const fs = Math.max(4, th * 0.6);
      const unit = `${L.content}  ✦  `;
      const reps = Math.max(1, Math.min(6, Math.ceil(tw / Math.max(1, unit.length * fs * 0.75))));
      return (
        <View style={[styles.tape, { width: tw, height: th, backgroundColor: L.color }]}>
          {typing ? (
            <Words
              text={L.content}
              amt={amt}
              typing={typing}
              style={[styles.signText, { fontSize: fs, color: L.color2 }]}
            />
          ) : (
            <Text numberOfLines={1} style={[styles.signText, { fontSize: fs, color: L.color2 }]}>
              {unit.repeat(reps)}
            </Text>
          )}
        </View>
      );
    }
    case 'pixels':
      return <PixelArt L={L} s={s} />;
    default:
      return <Shape L={L} s={s} />;
  }
}

function Shape({ L, s }: { L: SceneLayer; s: number }) {
  const c = L.color;
  switch (L.shape) {
    case 'square':
      return <View style={{ width: s, height: s, borderRadius: s * 0.08, backgroundColor: c }} />;
    case 'bar':
      return (
        <View
          style={{
            width: s * 2.4,
            height: Math.max(3, s * 0.3),
            borderRadius: s * 0.08,
            backgroundColor: c,
            borderWidth: 1,
            borderColor: L.color2,
          }}
        />
      );
    case 'ring':
      return (
        <View
          style={{
            width: s,
            height: s,
            borderRadius: s / 2,
            borderWidth: Math.max(1.5, s * 0.11),
            borderColor: c,
          }}
        />
      );
    case 'line':
      return (
        <View style={{ width: s * 2.6, height: Math.max(1.5, s * 0.05), backgroundColor: c }} />
      );
    case 'triangle':
      return (
        <View
          style={{
            width: 0,
            height: 0,
            borderLeftWidth: s / 2,
            borderRightWidth: s / 2,
            borderBottomWidth: s * 0.87,
            borderLeftColor: 'transparent',
            borderRightColor: 'transparent',
            borderBottomColor: c,
          }}
        />
      );
    case 'diamond':
      return (
        <View
          style={{
            width: s * 0.72,
            height: s * 0.72,
            backgroundColor: c,
            transform: [{ rotate: '45deg' }],
          }}
        />
      );
    case 'pill':
      return (
        <View
          style={{ width: s * 1.8, height: s * 0.7, borderRadius: s * 0.35, backgroundColor: c }}
        />
      );
    case 'cross':
      return (
        <View style={[styles.center, { width: s, height: s }]}>
          {[45, -45].map(r => (
            <View
              key={r}
              style={[
                styles.abs,
                {
                  width: s * 1.1,
                  height: Math.max(2, s * 0.18),
                  borderRadius: s * 0.09,
                  backgroundColor: c,
                  transform: [{ rotate: `${r}deg` }],
                },
              ]}
            />
          ))}
        </View>
      );
    case 'star':
      return <Text style={{ fontSize: s, lineHeight: s * 1.15, color: c }}>★</Text>;
    case 'heart':
      return <Text style={{ fontSize: s, lineHeight: s * 1.15, color: c }}>♥</Text>;
    case 'arc':
      return (
        <View
          style={{
            width: s,
            height: s,
            borderRadius: s / 2,
            borderWidth: Math.max(1.5, s * 0.12),
            borderColor: 'transparent',
            borderTopColor: c,
            borderRightColor: c,
            transform: [{ rotate: '-45deg' }],
          }}
        />
      );
    case 'dots':
      return (
        <View style={styles.row}>
          {[0, 1, 2].map(i => (
            <View
              key={i}
              style={{
                width: s * 0.26,
                height: s * 0.26,
                borderRadius: s * 0.13,
                marginHorizontal: s * 0.06,
                backgroundColor: c,
              }}
            />
          ))}
        </View>
      );
    case 'burst':
      return (
        <View style={[styles.center, { width: s, height: s }]}>
          {[0, 30, 60].map(r => (
            <View
              key={r}
              style={[
                styles.abs,
                {
                  width: s * 0.72,
                  height: s * 0.72,
                  backgroundColor: c,
                  transform: [{ rotate: `${r}deg` }],
                },
              ]}
            />
          ))}
          <View
            style={{
              width: s * 0.46,
              height: s * 0.46,
              borderRadius: s * 0.23,
              backgroundColor: L.color2,
            }}
          />
        </View>
      );
    default:
      return <View style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: c }} />;
  }
}

// ── 요소 하나 (등장 + 반복 움직임) ───────────────────────────────────────────

interface Inst {
  key: string;
  L: SceneLayer;
  cx: number;
  cy: number;
  s: number;
  rot: number;
  phase: number;
  dir: number;
  d: number;
}

function Item({
  it,
  amt,
  clk,
  w,
  h,
}: {
  it: Inst;
  amt: SharedValue<number>;
  clk: SharedValue<number>;
  w: number;
  h: number;
}) {
  const { L, s, rot, phase, dir, d, cx } = it;
  const enter = L.enter;
  const loop = L.loop;
  const box = Math.max(w, h) * 2;
  const start = d * 0.8;
  const typing =
    enter === 'type' &&
    (L.kind === 'text' || L.kind === 'sign' || L.kind === 'bubble' || L.kind === 'tape')
      ? { from: start, to: start + 0.2 }
      : null;

  const style = useAnimatedStyle(() => {
    const k = clamp01((amt.value - start) / 0.2);
    const e = 1 - (1 - k) * (1 - k);
    let op = L.opacity * clamp01(k * 3);
    let tx = 0;
    let ty = 0;
    let sc = 1;
    let sx = 1;
    let rz = rot;
    switch (enter) {
      case 'pop':
        sc = k < 0.7 ? (k / 0.7) * 1.15 : 1.15 - ((k - 0.7) / 0.3) * 0.15;
        break;
      case 'drop':
        ty = -(1 - e) * h * 0.7;
        break;
      case 'rise':
        ty = (1 - e) * h * 0.7;
        break;
      case 'slide':
        tx = (1 - e) * w * 0.8 * dir;
        break;
      case 'spin':
        rz += (1 - e) * 540;
        sc = e;
        break;
      case 'fade':
        op = L.opacity * k;
        break;
      case 'grow':
        sc = e;
        break;
      case 'stamp':
        sc = 2.6 - 1.6 * e;
        op = L.opacity * clamp01(k * 2);
        break;
      case 'zoom':
        sc = 0.05 + 0.95 * e * e;
        rz += (1 - e) * 20;
        break;
      case 'unfold':
        sx = e;
        break;
      case 'swing':
        rz += Math.sin(k * Math.PI * 3) * (1 - k) * 45;
        ty = -(1 - e) * 30;
        break;
      case 'glitch': {
        const on = k >= 1 || Math.sin(k * 70) > -0.2;
        op = on ? L.opacity * clamp01(k * 2) : L.opacity * 0.15;
        tx = (k < 1 ? Math.sin(k * 90) * 10 : 0) * (1 - k);
        break;
      }
      case 'bounce':
        ty = -Math.abs(Math.cos(k * Math.PI * 2.5)) * (1 - k) * h * 0.45;
        break;
      case 'type':
        if (!typing) sc = e;
        else op = L.opacity * (k > 0 ? 1 : 0);
        break;
    }

    // 반복 움직임 — 나타난 만큼만
    const t = (clk.value + phase) * TAU;
    const m = k;
    switch (loop) {
      case 'float':
        ty += Math.sin(t) * 6 * m;
        break;
      case 'spin':
        rz += ((clk.value + phase) % 1) * 360 * m;
        break;
      case 'pulse':
        sc *= 1 + Math.sin(t * 2) * 0.12 * m;
        break;
      case 'sway':
        rz += Math.sin(t) * 12 * m;
        break;
      case 'bounce':
        ty -= Math.abs(Math.sin(t * 2)) * 10 * m;
        break;
      case 'blink':
        op *= Math.sin(t * 3) > -0.4 ? 1 : 0.12;
        break;
      case 'orbit': {
        const R = s * 0.45 + 6;
        tx += Math.cos(t) * R * m;
        ty += Math.sin(t) * R * m;
        break;
      }
      case 'jitter':
        tx += Math.sin(t * 13) * 2.2 * m;
        ty += Math.cos(t * 17) * 2.2 * m;
        break;
      case 'wave':
        ty += Math.sin(t + (cx / Math.max(1, w)) * 8) * 8 * m;
        break;
      case 'flip':
        sx *= m > 0 ? Math.cos(t) : 1;
        break;
      case 'heartbeat': {
        const p = Math.max(0, Math.sin(t * 2));
        sc *= 1 + Math.pow(p, 6) * 0.25 * m;
        break;
      }
      case 'drift': {
        const f = (clk.value * 0.5 + phase) % 1;
        tx += (f - 0.5) * w * 0.7 * m;
        op *= 1 - Math.pow(Math.abs(f - 0.5) * 2, 4) * m;
        break;
      }
      case 'fall': {
        const f = (clk.value + phase) % 1;
        ty += (f - 0.35) * h * 0.9 * m;
        op *= 1 - Math.pow(Math.abs(f - 0.5) * 2, 4) * m;
        break;
      }
      case 'bubble': {
        const f = (clk.value * 0.7 + phase) % 1;
        ty -= (f - 0.35) * h * 0.8 * m;
        tx += Math.sin(t * 2) * 4 * m;
        op *= 1 - Math.pow(Math.abs(f - 0.5) * 2, 4) * m;
        break;
      }
      case 'shimmer':
        op *= 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 2)) * m + 0.45 * (1 - m);
        sc *= 0.92 + 0.08 * Math.sin(t * 2) * m + 0.08 * (1 - m);
        break;
      default:
        break;
    }
    return {
      opacity: op,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { rotate: `${rz}deg` },
        { scaleX: sc * sx },
        { scaleY: sc },
      ],
    };
  });

  const halo = useAnimatedStyle(() => {
    if (loop !== 'rainbow') return {};
    const f = (clk.value * 0.5 + phase) % 1;
    return {
      opacity: 0.5 * clamp01((amt.value - start) / 0.2),
      backgroundColor: interpolateColor(f, RAINBOW_AT, RAINBOW),
      transform: [{ scale: 1 + Math.sin(f * TAU * 2) * 0.12 }],
    };
  });

  return (
    <Animated.View
      style={[
        styles.anchor,
        { left: it.cx - box / 2, top: it.cy - box / 2, width: box, height: box },
        style,
      ]}
    >
      {loop === 'rainbow' && (
        <Animated.View
          style={[styles.abs, { width: s * 1.3, height: s * 1.3, borderRadius: s * 0.65 }, halo]}
        />
      )}
      <Body L={L} s={s} w={w} amt={amt} typing={typing} />
    </Animated.View>
  );
}

// ── 장면 전체 ────────────────────────────────────────────────────────────────

/** 섹션 위에 Claude 가 조합한 장면을 그린다 */
export const SceneOverlay = memo(function SceneOverlay({
  scene,
  amt,
  w,
  h,
  seed,
}: {
  scene: PrankScene;
  amt: SharedValue<number>;
  w: number;
  h: number;
  seed: number;
}) {
  const clk = useClock(true);
  const insts = useMemo(() => {
    const r = seeded(seed * 7 + scene.layers.length * 131 + 17);
    const short = Math.max(1, Math.min(w, h));
    const out: Inst[] = [];
    scene.layers.forEach((L, li) => {
      for (let j = 0; j < L.count; j++) {
        const many = L.count > 1;
        out.push({
          key: `${li}-${j}`,
          L,
          cx: L.x * w + (many ? (r() * 2 - 1) * L.spread * w * 0.5 : 0),
          cy: L.y * h + (many ? (r() * 2 - 1) * L.spread * h * 0.5 : 0),
          s: Math.max(4, short * L.size * (many ? 0.75 + r() * 0.5 : 1)),
          rot: L.rotate + (many ? (r() - 0.5) * 40 : 0),
          phase: r(),
          dir: r() < 0.5 ? -1 : 1,
          d: clamp01(L.delay + (many ? (j / L.count) * 0.15 : 0)),
        });
      }
    });
    return out;
  }, [scene, w, h, seed]);
  if (w <= 0 || h <= 0) return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.clip]} pointerEvents="none">
      <Backdrop scene={scene} amt={amt} w={w} h={h} seed={seed} />
      {insts.map(it => (
        <Item key={it.key} it={it} amt={amt} clk={clk} w={w} h={h} />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  clip: { overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  anchor: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  text: {
    fontFamily: FONT,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  signText: { fontFamily: FONT, fontWeight: '800' },
  sign: { alignItems: 'center', justifyContent: 'center', elevation: 3 },
  signPost: { borderLeftWidth: 1.5, borderRightWidth: 1.5 },
  bubble: { alignItems: 'center', justifyContent: 'center', elevation: 2 },
  tape: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    elevation: 2,
  },
});

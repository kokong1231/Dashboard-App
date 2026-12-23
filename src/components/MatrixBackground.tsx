import React, { memo, useEffect, useMemo, useState } from 'react';
import { AppState, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  SharedValue,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, FONTS } from '@/theme';
import { startAmbient } from '@/utils/ambient';

/**
 * 디지털 레인.
 *
 * 성능 설계:
 *  - 스트림 하나 = 네이티브 텍스트 뷰 하나. 글자별 애니메이션 노드가 없다.
 *  - 움직임은 transform(translateY)만 사용 → 레이아웃/텍스트 재측정 없음.
 *  - 모든 스트림이 공유 클럭 하나로 구동된다 (애니메이션 드라이버 1개).
 *  - JS 타이머/리렌더 없음. 앱이 백그라운드로 가면 클럭을 멈춘다.
 */

const GLYPHS = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789Z:=*+<>';

// 공유 클럭 한 바퀴(ms). 각 스트림은 이 시간 동안 정수 번(laps) 낙하하므로
// 클럭이 0으로 되감길 때 끊김이 없다.
const CLOCK_MS = 60_000;

const TRAIL_BANDS = [
  { until: 0.4, color: 'rgba(0, 255, 65, 0.16)' },
  { until: 0.75, color: 'rgba(0, 255, 65, 0.42)' },
  { until: 1, color: 'rgba(0, 255, 65, 0.85)' },
];

interface StreamConfig {
  key: number;
  x: number;
  fontSize: number;
  lineHeight: number;
  height: number;
  opacity: number;
  laps: number;
  phase: number;
  /** 꼬리 → 머리 순서의 색상 밴드별 텍스트 */
  bands: string[];
  head: string;
}

function randomGlyphs(n: number): string[] {
  return Array.from({ length: n }, () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)]);
}

function buildStreams(width: number, height: number, count: number): StreamConfig[] {
  const colW = width / count;
  // 낮은 컨테이너(헤더 등)에서는 짧은 스트림만 사용
  const maxLen = Math.max(5, Math.min(22, Math.floor(height / 14)));
  const minLen = Math.max(3, Math.floor(maxLen / 3));

  return Array.from({ length: count }, (_, i) => {
    // 깊이감: 먼 층은 작고 어둡고 느리게, 가까운 층은 크고 밝고 빠르게
    const depth = Math.random();
    const fontSize = Math.round(10 + depth * 5);
    const lineHeight = fontSize + 3;
    const length = minLen + Math.floor(Math.random() * (maxLen - minLen + 1));
    const glyphs = randomGlyphs(length);
    const trail = glyphs.slice(0, -1);

    let from = 0;
    const bands = TRAIL_BANDS.map(b => {
      const to = Math.round(trail.length * b.until);
      const text = trail
        .slice(from, to)
        .map(g => `${g}\n`)
        .join('');
      from = to;
      return text;
    });

    return {
      key: i,
      x: Math.round(i * colW + (colW - fontSize) / 2),
      fontSize,
      lineHeight,
      height: length * lineHeight,
      opacity: 0.35 + depth * 0.65,
      laps: 8 + Math.round(depth * 10 + Math.random() * 6),
      phase: Math.random(),
      bands,
      head: glyphs[glyphs.length - 1],
    };
  });
}

interface StreamProps {
  config: StreamConfig;
  clock: SharedValue<number>;
  travel: number;
}

const Stream = memo(({ config, clock, travel }: StreamProps) => {
  const { laps, phase, height } = config;

  const animStyle = useAnimatedStyle(() => {
    const p = (clock.value * laps + phase) % 1;
    return { transform: [{ translateY: p * (travel + height) - height }] };
  });

  return (
    <Animated.View
      style={[styles.stream, { left: config.x, opacity: config.opacity }, animStyle]}
      renderToHardwareTextureAndroid
      shouldRasterizeIOS
    >
      <Text
        allowFontScaling={false}
        style={[styles.glyphs, { fontSize: config.fontSize, lineHeight: config.lineHeight }]}
      >
        {config.bands.map((text, i) => (
          <Text key={i} style={{ color: TRAIL_BANDS[i].color }}>
            {text}
          </Text>
        ))}
        <Text style={styles.head}>{config.head}</Text>
      </Text>
    </Animated.View>
  );
});

interface MatrixBackgroundProps {
  /** 이 높이까지만 렌더링 (헤더처럼 좁은 영역용). 기본값: 화면 높이 */
  containerHeight?: number;
  /** 스트림(열) 개수 */
  streams?: number;
  /** 전체 밝기 */
  opacity?: number;
}

const MatrixBackground = memo(
  ({ containerHeight, streams = 28, opacity = 1 }: MatrixBackgroundProps) => {
    const { width, height: windowHeight } = useWindowDimensions();
    const height = containerHeight ?? windowHeight;

    const configs = useMemo(() => buildStreams(width, height, streams), [width, height, streams]);

    const clock = useSharedValue(0);
    const [appActive, setAppActive] = useState(AppState.currentState !== 'background');

    useEffect(() => {
      const sub = AppState.addEventListener('change', st => setAppActive(st === 'active'));
      return () => sub.remove();
    }, []);

    useEffect(() => {
      if (!appActive) return;
      clock.value = 0;
      startAmbient(
        clock,
        withRepeat(withTiming(1, { duration: CLOCK_MS, easing: Easing.linear }), -1, false),
      );
      return () => cancelAnimation(clock);
    }, [appActive, clock]);

    return (
      <View style={[StyleSheet.absoluteFill, styles.root, { opacity }]} pointerEvents="none">
        {configs.map(config => (
          <Stream key={config.key} config={config} clock={clock} travel={height} />
        ))}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  root: {
    overflow: 'hidden',
  },
  stream: {
    position: 'absolute',
    top: 0,
  },
  glyphs: {
    fontFamily: FONTS.mono,
    textAlign: 'center',
    includeFontPadding: false,
  },
  head: {
    color: COLORS.glyph,
  },
});

Stream.displayName = 'MatrixStream';
MatrixBackground.displayName = 'MatrixBackground';

export default MatrixBackground;

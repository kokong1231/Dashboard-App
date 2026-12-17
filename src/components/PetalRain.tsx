import React, { memo, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

// 테마(보라)와 어울리는 벚꽃·라일락 톤
const PETAL_COLORS = ['#FFC4DD', '#F9B4D0', '#E8C1FF', '#D7A8FF', '#FFD6E8'];

interface PetalSpec {
  id: number;
  x: number;
  size: number;
  dur: number;
  sway: number;
  waves: number;
  spin: number;
  color: string;
}

let nextId = 1;

function Petal({
  spec,
  height,
  onDone,
}: {
  spec: PetalSpec;
  height: number;
  onDone: (id: number) => void;
}) {
  const t = useSharedValue(0);

  useEffect(() => {
    t.value = withTiming(1, { duration: spec.dur, easing: Easing.linear });
    const id = setTimeout(() => onDone(spec.id), spec.dur + 50);
    return () => clearTimeout(id);
  }, [spec, t, onDone]);

  const style = useAnimatedStyle(() => {
    const p = t.value;
    return {
      opacity: p < 0.08 ? p / 0.08 : p > 0.85 ? (1 - p) / 0.15 : 1,
      transform: [
        { translateX: spec.x + Math.sin(p * Math.PI * 2 * spec.waves) * spec.sway },
        { translateY: -spec.size * 2 + p * (height + spec.size * 4) },
        { rotate: `${p * spec.spin}deg` },
        // 살짝 뒤집히는 느낌
        { scaleX: 0.55 + 0.45 * Math.abs(Math.cos(p * Math.PI * 3)) },
      ],
    };
  });

  return (
    <Animated.View
      style={[
        styles.petal,
        {
          width: spec.size,
          height: spec.size * 0.72,
          borderTopLeftRadius: spec.size,
          borderBottomRightRadius: spec.size,
          backgroundColor: spec.color,
        },
        style,
      ]}
    />
  );
}

/**
 * 섹션 위로 가끔 꽃잎이 천천히 흩날린다.
 * 4~11초 간격으로 1~2장씩, 한 번에 최대 4장. 전부 UI 스레드 애니메이션.
 */
function PetalRain({ seed = 0 }: { seed?: number }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [petals, setPetals] = useState<PetalSpec[]>([]);

  useEffect(() => {
    if (size.w <= 0) return;
    let timer: ReturnType<typeof setTimeout>;
    const spawn = () => {
      const count = Math.random() < 0.35 ? 2 : 1;
      setPetals(prev => {
        if (prev.length >= 4) return prev;
        const add: PetalSpec[] = Array.from({ length: count }, () => {
          const s = 7 + Math.random() * 6;
          return {
            id: nextId++,
            x: Math.random() * (size.w - s),
            size: s,
            dur: 7000 + Math.random() * 6000,
            sway: 10 + Math.random() * 22,
            waves: 1 + Math.random() * 1.5,
            spin: (Math.random() < 0.5 ? -1 : 1) * (180 + Math.random() * 360),
            color: PETAL_COLORS[Math.floor(Math.random() * PETAL_COLORS.length)],
          };
        });
        return [...prev, ...add];
      });
      timer = setTimeout(spawn, 4000 + Math.random() * 7000);
    };
    // 섹션마다 시작 시점을 흩어 동시에 떨어지지 않게
    timer = setTimeout(spawn, 1500 + ((seed * 1700) % 6000) + Math.random() * 2000);
    return () => clearTimeout(timer);
  }, [size.w, seed]);

  const remove = React.useCallback((id: number) => {
    setPetals(prev => prev.filter(p => p.id !== id));
  }, []);

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={e => {
        const { width, height } = e.nativeEvent.layout;
        if (width !== size.w || height !== size.h) setSize({ w: width, h: height });
      }}
    >
      {petals.map(p => (
        <Petal key={p.id} spec={p} height={size.h} onDone={remove} />
      ))}
    </View>
  );
}

export default memo(PetalRain);

const styles = StyleSheet.create({
  petal: {
    position: 'absolute',
    top: 0,
    left: 0,
    opacity: 0,
  },
});

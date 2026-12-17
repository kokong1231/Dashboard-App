import React, { memo, useEffect, useMemo, useState } from 'react';
import Svg, { Rect } from 'react-native-svg';
import { EyeShape, FrameName, PetSprite, frameCells } from '../sprites';

export type Mood = 'idle' | 'happy' | 'surprised';

const ANIM: Record<Mood, { frames: FrameName[]; fps: number }> = {
  idle: { frames: ['idle_1', 'idle_1', 'idle_1', 'idle_2'], fps: 2 },
  happy: { frames: ['happy_1', 'happy_2'], fps: 3 },
  surprised: { frames: ['surprised_1'], fps: 1 },
};

interface Props {
  sprite: PetSprite;
  /** 픽셀 하나의 크기 (dp) */
  px: number;
  mood?: Mood;
  eyes?: EyeShape | null;
}

function PixelPet({ sprite, px, mood = 'idle', eyes = null }: Props) {
  const anim = ANIM[mood];
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (anim.frames.length < 2) return;
    const id = setInterval(() => setTick(t => t + 1), 1000 / anim.fps);
    return () => clearInterval(id);
  }, [anim]);

  const frame = anim.frames[tick % anim.frames.length];
  // 눈 모양을 덧씌울 땐 눈 깜빡임 프레임 대신 기본 얼굴을 쓴다
  const base: FrameName = eyes && frame === 'idle_2' ? 'idle_1' : frame;
  const cells = useMemo(() => frameCells(sprite, base, eyes), [sprite, base, eyes]);
  const size = 16 * px;

  return (
    <Svg width={size} height={size} viewBox="0 0 16 16">
      {cells.map((c, i) => (
        <Rect key={i} x={c.x} y={c.y} width={c.w} height={1} fill={c.color} />
      ))}
    </Svg>
  );
}

export default memo(PixelPet);

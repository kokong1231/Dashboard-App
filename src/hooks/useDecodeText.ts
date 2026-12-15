import { useEffect, useState } from 'react';

const GLYPHS = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎ0123456789';
const TICK_MS = 50;

function scramble(text: string, revealed: number): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    out += i < revealed || ch === ' ' ? ch : GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
  }
  return out;
}

/**
 * 무작위 글리프가 왼쪽부터 실제 문자로 "해독"되는 일회성 효과.
 * duration 동안만 타이머가 돌고, 끝나면 완전히 멈춘다.
 */
export function useDecodeText(text: string, duration = 900, delay = 0): string {
  const [display, setDisplay] = useState(() => scramble(text, 0));

  useEffect(() => {
    const steps = Math.max(1, Math.round(duration / TICK_MS));
    let step = 0;
    let interval: ReturnType<typeof setInterval> | undefined;

    const timeout = setTimeout(() => {
      interval = setInterval(() => {
        step += 1;
        if (step >= steps) {
          setDisplay(text);
          clearInterval(interval);
          return;
        }
        setDisplay(scramble(text, Math.floor((step / steps) * text.length)));
      }, TICK_MS);
    }, delay);

    return () => {
      clearTimeout(timeout);
      if (interval) clearInterval(interval);
    };
  }, [text, duration, delay]);

  return display;
}

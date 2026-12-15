import { useEffect, useState } from 'react';

// 반각 문자 자리에 들어가는 글리프
const NARROW = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎ0123456789';
// 한글 등 전각 문자 자리에 들어가는 글리프 — 폭이 같아 해독 중에도 줄바꿈이 흔들리지 않는다
const WIDE = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン';
const TICK_MS = 50;

/** (글자 위치, 단계)로 결정되는 글리프 — 순수 함수라 렌더 중에 호출해도 안전하다 */
function pick(set: string, i: number, step: number): string {
  const v = Math.sin((i + 1) * 12.9898 + (step + 1) * 78.233) * 43758.5453;
  return set[Math.floor((v - Math.floor(v)) * set.length)];
}

function scramble(text: string, revealed: number, step: number): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (i < revealed || ch === ' ' || ch === '\n') out += ch;
    else out += pick(ch.charCodeAt(0) >= 0x1100 ? WIDE : NARROW, i, step);
  }
  return out;
}

/**
 * 무작위 글리프가 왼쪽부터 실제 문자로 "해독"되는 효과.
 * 마운트 시 한 번, 그리고 text가 바뀔 때마다 다시 재생된다.
 * duration 동안만 타이머가 돌고, 끝나면 완전히 멈춘다.
 */
export function useDecodeText(text: string, duration = 900, delay = 0): string {
  const steps = Math.max(1, Math.round(duration / TICK_MS));
  const [state, setState] = useState({ text, step: 0 });

  // text가 바뀐 그 렌더에서 바로 뒤섞인 상태로 시작 (이전 글자가 한 프레임 남지 않게)
  if (state.text !== text) setState({ text, step: 0 });

  useEffect(() => {
    let n = 0;
    let interval: ReturnType<typeof setInterval> | undefined;

    const timeout = setTimeout(() => {
      interval = setInterval(() => {
        n += 1;
        const step = n;
        setState(s => (s.text === text ? { text, step } : s));
        if (n >= steps) clearInterval(interval);
      }, TICK_MS);
    }, delay);

    return () => {
      clearTimeout(timeout);
      if (interval) clearInterval(interval);
    };
  }, [text, steps, delay]);

  const step = state.text === text ? state.step : 0;
  if (step >= steps) return text;
  return scramble(text, Math.floor((step / steps) * text.length), step);
}

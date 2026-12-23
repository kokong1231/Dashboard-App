/* eslint-disable @typescript-eslint/no-explicit-any -- Reanimated 내부 객체는 공개 타입이 없다 */
import { SharedValue, cancelAnimation, runOnUI } from 'react-native-reanimated';

/**
 * 끝없이 도는 장식 애니메이션(디지털 레인, 둥실거림, 깜빡임 …) 전용 드라이버.
 *
 * withRepeat 를 shared value 에 바로 넣으면 화면 주사율(90Hz)마다 값이 바뀌어,
 * 가만히 둔 대시보드도 매 프레임 커밋·다시 그리기를 한다 → 배터리 소모의 대부분.
 * 여기에 등록한 루프는 모두 "같은 프레임"에 약 30fps 로 함께 갱신되므로
 * 그 사이 프레임은 그릴 것이 없어 건너뛴다. 속도·모양은 그대로다(시간 기준 계산).
 *
 * 터치·스크롤·이동처럼 짧게 끝나는 애니메이션은 기존대로 직접 넣어 전체 주사율로 돌린다.
 *
 * Reanimated valueSetter 와 같은 규약(_animation / cancelled)을 써서, 값에 다른 애니메이션을
 * 넣거나 cancelAnimation 하면 루프가 자동으로 멈춘다. (내부 필드라 Reanimated 를 올릴 땐 확인할 것)
 */

// 33.3ms(30fps)보다 조금 짧게 잡아 60/90/120Hz 의 vsync 흔들림에도 간격이 일정하다
const MIN_FRAME_MS = 30;

function attach(sv: any, definition: any): void {
  'worklet';
  const g = globalThis as any;
  const previous = sv._animation;
  if (previous) previous.cancelled = true;

  const animation = typeof definition === 'function' ? definition() : definition;
  // 이미 목표값이면 할 일이 없다 (valueSetter 와 같은 처리 — withTiming/withSpring 의 current 는 목표값)
  if (!animation.isHigherOrder && sv.value === animation.current) {
    sv._animation = null;
    animation.callback?.(true);
    return;
  }
  const startedAt = g.__frameTimestamp || g._getAnimationTimestamp();
  animation.onStart(animation, sv.value, startedAt, previous);
  animation.timestamp = startedAt;
  sv._animation = animation;

  if (!g.__ambientLoops) g.__ambientLoops = { items: [], last: 0, running: false };
  const loops = g.__ambientLoops;
  loops.items.push({ sv, animation, done: false });
  if (loops.running) return;
  loops.running = true;

  const tick = (now: number) => {
    if (now - loops.last >= MIN_FRAME_MS) {
      loops.last = now;
      // 콜백이 도는 동안 새 루프가 등록될 수 있어 사본을 돈다
      loops.items.slice().forEach((item: any) => {
        const a = item.animation;
        if (a.cancelled) {
          item.done = true;
          a.callback?.(false);
          return;
        }
        const ts = Math.max(now, a.timestamp);
        const finished = a.onFrame(a, ts);
        a.timestamp = ts;
        item.sv._value = a.current;
        if (finished) {
          item.done = true;
          a.callback?.(true);
        }
      });
      loops.items = loops.items.filter((item: any) => !item.done);
    }
    if (loops.items.length > 0) requestAnimationFrame(tick);
    else loops.running = false;
  };
  requestAnimationFrame(tick);
}

/** 반복 애니메이션을 약 30fps 로 시작한다. 돌려주는 함수를 부르면 멈춘다 (useEffect 정리용). */
export function startAmbient(sv: SharedValue<number>, animation: number): () => void {
  runOnUI(attach)(sv, animation);
  return () => cancelAnimation(sv);
}

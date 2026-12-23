jest.mock('react-native-reanimated', () => ({
  cancelAnimation: (sv: any) => {
    if (sv._animation) sv._animation.cancelled = true;
    sv._animation = null;
  },
  runOnUI: (fn: any) => fn,
}));

import { startAmbient } from '../src/utils/ambient';

let queue: ((ts: number) => void)[] = [];
let now = 0;
const g = globalThis as any;

function frames(n: number, dt: number) {
  for (let i = 0; i < n; i++) {
    now += dt;
    const q = queue;
    queue = [];
    q.forEach(fn => fn(now));
  }
}

const makeSv = () => {
  const writes: number[] = [];
  return {
    writes,
    value: 0,
    _animation: null as any,
    set _value(v: number) {
      this.value = v;
      writes.push(now);
    },
  };
};
// 시간을 그대로 값으로 내는 끝나지 않는 애니메이션
const clock = () => () => ({
  isHigherOrder: true,
  onStart: jest.fn(),
  onFrame(a: any, ts: number) {
    a.current = ts;
    return false;
  },
  current: 0,
});

beforeEach(() => {
  queue = [];
  now = 1000;
  delete g.__ambientLoops;
  g._getAnimationTimestamp = () => now;
  g.requestAnimationFrame = (fn: any) => queue.push(fn);
});

test.each([
  [90, 30],
  [60, 30],
  [120, 30],
])('%iHz 화면에서도 초당 약 %i번만 값을 바꾼다', (hz, fps) => {
  const sv = makeSv();
  startAmbient(sv as any, clock() as any);
  frames(hz, 1000 / hz);
  expect(Math.abs(sv.writes.length - fps)).toBeLessThanOrEqual(1);
});

test('여러 루프가 같은 프레임에 함께 갱신된다', () => {
  const a = makeSv();
  const b = makeSv();
  startAmbient(a as any, clock() as any);
  frames(1, 1000 / 90);
  startAmbient(b as any, clock() as any);
  frames(45, 1000 / 90);
  expect(b.writes.every(t => a.writes.includes(t))).toBe(true);
});

test('정리 함수를 부르면 값도 프레임 요청도 멈춘다', () => {
  const sv = makeSv();
  const stop = startAmbient(sv as any, clock() as any);
  frames(9, 1000 / 90);
  stop();
  const n = sv.writes.length;
  frames(9, 1000 / 90);
  expect(sv.writes.length).toBe(n);
  expect(queue.length).toBe(0);
});

test('멈췄다가 다시 시작할 수 있다', () => {
  const sv = makeSv();
  startAmbient(sv as any, clock() as any)();
  frames(5, 1000 / 90);
  startAmbient(sv as any, clock() as any);
  frames(9, 1000 / 90);
  expect(sv.writes.length).toBeGreaterThan(0);
  expect(queue.length).toBe(1);
});

test('이미 목표값이면 프레임을 요청하지 않는다', () => {
  const sv = makeSv();
  startAmbient(sv as any, (() => ({ current: 0, onStart: jest.fn(), onFrame: jest.fn() })) as any);
  expect(queue.length).toBe(0);
  expect(sv._animation).toBeNull();
});

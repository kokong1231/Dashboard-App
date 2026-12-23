import { FRAME_LIMITER_JS, canLimitFrames } from '../src/utils/webFrameLimiter';

function run(animations: any[], svgs: any[] = []) {
  let now = 0;
  let load = () => {};
  let tick = () => {};
  const win: any = { addEventListener: (_: string, f: any) => (load = f) };
  const doc = { getAnimations: () => animations, querySelectorAll: () => svgs };
  // eslint-disable-next-line no-new-func
  new Function('window', 'document', 'performance', 'setInterval', FRAME_LIMITER_JS)(
    win,
    doc,
    { now: () => now },
    (f: any) => (tick = f),
  );
  load();
  return { win, step: (ms: number) => ((now += ms), tick()) };
}

const anim = (endTime: number, playState = 'running') => ({
  playState,
  currentTime: 0,
  playbackRate: 1,
  effect: { getComputedTiming: () => ({ endTime }) },
  pause() {
    this.playState = 'paused';
  },
  finish() {
    this.playState = 'finished';
  },
});

test('CSS 애니메이션은 실제 흐른 시간만큼 진행하고 끝나면 finish 한다', () => {
  const a = anim(100);
  const { step } = run([a]);
  step(33);
  expect(a.currentTime).toBe(33);
  step(40);
  expect(a.currentTime).toBe(73);
  step(33);
  expect(a.playState).toBe('finished');
});

test('원래 멈춰 있던 애니메이션은 건드리지 않는다', () => {
  const a = anim(100, 'paused');
  run([a]).step(33);
  expect(a.currentTime).toBe(0);
});

test('SVG 시계도 같은 속도로 흐른다', () => {
  const s = {
    querySelector: () => ({}),
    pauseAnimations: jest.fn(),
    getCurrentTime: () => 0,
    setCurrentTime: jest.fn(),
  };
  const { step } = run([], [s]);
  step(100);
  expect(s.pauseAnimations).toHaveBeenCalledTimes(1);
  expect(s.setCurrentTime.mock.lastCall[0]).toBeCloseTo(0.1);
});

test('requestAnimationFrame 은 틱마다 한 번 실행되고 취소된다', () => {
  const { win, step } = run([]);
  const f = jest.fn();
  const g = jest.fn();
  win.requestAnimationFrame(f);
  win.cancelAnimationFrame(win.requestAnimationFrame(g));
  step(33);
  step(33);
  expect(f).toHaveBeenCalledTimes(1);
  expect(g).not.toHaveBeenCalled();
});

test('재생을 직접 제어하는 조각은 제외한다', () => {
  expect(canLimitFrames('<style>.a{animation:x 1s infinite}</style>')).toBe(true);
  expect(canLimitFrames('<style>.a{animation-play-state:paused}</style>')).toBe(false);
  expect(canLimitFrames('<script>el.style.animationPlayState="paused"</script>')).toBe(false);
});

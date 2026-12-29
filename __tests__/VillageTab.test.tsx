/**
 * @format
 */

import React from 'react';
import { AppState, BackHandler, Text, TouchableOpacity } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { WebView } from 'react-native-webview';
import VillageTab from '../src/village/VillageTab';
import { useVillageStore } from '../src/village/useVillageStore';
import { useWeatherStore } from '../src/store/useWeatherStore';
import { useCrossLinkStore } from '../src/store/useCrossLinkStore';
import { useMediaStore } from '../src/store/useMediaStore';
import type { WeatherData } from '../src/types';

/* eslint-disable @typescript-eslint/no-require-imports */
jest.mock('react-native-webview', () => {
  const R = require('react');
  const { View } = require('react-native');
  const injectJavaScript = jest.fn();
  const mounted = jest.fn();
  const Mock = R.forwardRef((props: object, ref: unknown) => {
    R.useImperativeHandle(ref, () => ({ injectJavaScript }));
    R.useEffect(() => void mounted(), []);
    return <View {...props} />;
  });
  return { __esModule: true, WebView: Mock, default: Mock, handle: { injectJavaScript, mounted } };
});
jest.mock('react-native-geolocation-service', () => ({}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));

const { injectJavaScript, mounted } = require('react-native-webview').handle;

const weather = (temp: number): WeatherData =>
  ({
    current: { temperature_2m: temp, weather_code: 3 },
    daily: { sunrise: ['2026-12-24T07:40'], sunset: ['2026-12-24T17:22'] },
    location: { city: 'GWANGJU', latitude: 35.16, longitude: 126.85 },
  } as unknown as WeatherData);

let appStateListeners: ((s: string) => void)[] = [];
let backListeners: (() => boolean)[] = [];
let r: ReactTestRenderer.ReactTestRenderer;

beforeEach(() => {
  appStateListeners = [];
  backListeners = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, fn) => {
    appStateListeners.push(fn as (s: string) => void);
    return { remove: () => {} } as ReturnType<typeof AppState.addEventListener>;
  });
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_, fn) => {
    backListeners.push(fn as () => boolean);
    return { remove: () => void (backListeners = backListeners.filter(f => f !== fn)) };
  });
  useVillageStore.setState({ full: false, visible: true });
  useWeatherStore.setState({ data: null });
  useCrossLinkStore.setState({ phase: 'idle' });
  useMediaStore.setState({ expanded: false });
  injectJavaScript.mockClear();
  mounted.mockClear();
});

afterEach(() => {
  act(() => r.unmount());
  jest.useRealTimers();
  jest.restoreAllMocks();
});

function render() {
  act(() => {
    r = ReactTestRenderer.create(<VillageTab />);
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const web = () => r.root.findByType(WebView).props as Record<string, any>;
const post = (data: unknown) =>
  act(() =>
    web().onMessage({
      nativeEvent: { data: typeof data === 'string' ? data : JSON.stringify(data) },
    }),
  );
const ready = () => post({ type: 'ready' });
/** 페이지로 보낸 메시지들 */
const sent = () =>
  injectJavaScript.mock.calls.map(([js]: [string]) => {
    const m = /^window\.villageBridge&&window\.villageBridge\.receive\((.*)\);true;$/.exec(js);
    return JSON.parse(m![1]);
  });
const sentOf = (type: string) => sent().filter((m: { type: string }) => m.type === type);
const texts = () => r.root.findAllByType(Text).map(t => t.props.children);

test('주소에 who=kj&theme=soft 가 들어가고, 전체 화면을 오가도 source 는 그대로', () => {
  render();
  const source = web().source;
  expect(source.uri).toBe(
    'https://socket.jihun.site/village/?who=kj&theme=soft&mode=manage&layout=compact',
  );
  act(() => useVillageStore.getState().setFull(true));
  expect(web().source).toBe(source);
});

test('fullscreen 메시지를 받으면 full 이 바뀌고 layout 을 보냄', () => {
  render();
  ready();
  post({ type: 'fullscreen', value: true });
  expect(useVillageStore.getState().full).toBe(true);
  expect(sentOf('layout').pop()).toEqual({ type: 'layout', value: 'full' });
  post({ type: 'fullscreen', value: false });
  expect(useVillageStore.getState().full).toBe(false);
  expect(sentOf('layout').pop()).toEqual({ type: 'layout', value: 'compact' });
});

test('full 일 때만 뒤로 가기 버튼으로 전체 화면 해제', () => {
  render();
  expect(backListeners).toHaveLength(0);
  post({ type: 'fullscreen', value: true });
  expect(backListeners).toHaveLength(1);
  let handled = false;
  act(() => {
    handled = backListeners[0]();
  });
  expect(handled).toBe(true);
  expect(useVillageStore.getState().full).toBe(false);
  expect(backListeners).toHaveLength(0);
});

test('ready 전에 온 날씨는 ready 후 마지막 값만 한 번 주입', () => {
  render();
  act(() => useWeatherStore.setState({ data: weather(1) }));
  act(() => useWeatherStore.setState({ data: weather(2) }));
  expect(injectJavaScript).not.toHaveBeenCalled();
  ready();
  expect(sentOf('weather')).toEqual([
    {
      type: 'weather',
      temp: 2,
      code: 3,
      sunrise: '2026-12-24T07:40',
      sunset: '2026-12-24T17:22',
      city: 'GWANGJU',
      lat: 35.16,
      lon: 126.85,
    },
  ]);
  expect(sentOf('visible')).toEqual([{ type: 'visible', value: true }]);
  expect(sentOf('layout')).toEqual([{ type: 'layout', value: 'compact' }]);
});

test('온도·코드·일출·일몰 중 하나라도 없으면 weather 를 보내지 않음', () => {
  render();
  ready();
  const data = weather(5);
  const { sunrise, sunset } = data.daily;
  for (const partial of [
    { ...data, daily: {} },
    { ...data, daily: { sunrise } },
    { ...data, daily: { sunset } },
    { ...data, current: { weather_code: 3 } },
    { ...data, current: { temperature_2m: 5 } },
  ]) {
    act(() => useWeatherStore.setState({ data: partial as unknown as WeatherData }));
  }
  expect(sentOf('weather')).toEqual([]);
});

test('두 번째 ready 에 마지막 값을 다시 보냄', () => {
  render();
  ready();
  post({ type: 'fullscreen', value: true });
  act(() => useWeatherStore.setState({ data: weather(7) }));
  injectJavaScript.mockClear();
  ready();
  expect(sentOf('weather')).toHaveLength(1);
  expect(sentOf('weather')[0].temp).toBe(7);
  expect(sentOf('visible')).toEqual([{ type: 'visible', value: true }]);
  expect(sentOf('layout')).toEqual([{ type: 'layout', value: 'full' }]);
});

test('주소의 # 만 바뀌어 onLoadStart 가 와도 계속 보냄', () => {
  render();
  ready();
  act(() => web().onLoadStart?.({ nativeEvent: { url: `${web().source.uri}#x` } }));
  act(() => useWeatherStore.setState({ data: weather(9) }));
  expect(sentOf('weather').map((m: { temp: number }) => m.temp)).toEqual([9]);
});

const crash = () => act(() => web().onRenderProcessGone({ nativeEvent: { didCrash: false } }));
const retry = () => act(() => r.root.findByType(TouchableOpacity).props.onPress());

test('렌더러가 종료되면 WebView 를 새로 만들고, 새 페이지의 ready 를 기다림', () => {
  render();
  ready();
  act(() => useVillageStore.getState().setFull(true));
  expect(mounted).toHaveBeenCalledTimes(1);
  crash();
  expect(mounted).toHaveBeenCalledTimes(2);
  expect(useVillageStore.getState().full).toBe(false);
  expect(texts()).not.toContain('마을에 연결하지 못했어요');
  injectJavaScript.mockClear();
  act(() => useWeatherStore.setState({ data: weather(4) }));
  expect(injectJavaScript).not.toHaveBeenCalled();
  ready();
  expect(sentOf('weather').map((m: { temp: number }) => m.temp)).toEqual([4]);
  expect(sentOf('layout')).toEqual([{ type: 'layout', value: 'compact' }]);
});

test('1분 안에 3번 넘게 종료되면 다시 만들지 않고 안내, 다시 시도로 새로 만듦', () => {
  const now = 1_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  render();
  for (let i = 0; i < 3; i++) crash();
  expect(mounted).toHaveBeenCalledTimes(4);
  crash();
  expect(mounted).toHaveBeenCalledTimes(4);
  expect(r.root.findAllByType(WebView)).toHaveLength(0);
  expect(texts()).toContain('마을에 연결하지 못했어요');
  retry();
  expect(mounted).toHaveBeenCalledTimes(5);
  expect(texts()).not.toContain('마을에 연결하지 못했어요');
  // 다시 시도 뒤에는 다시 처음부터 센다
  crash();
  expect(mounted).toHaveBeenCalledTimes(6);
});

test('1분이 지난 종료는 세지 않음', () => {
  let now = 1_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  render();
  for (let i = 0; i < 6; i++) {
    crash();
    now += 30_000;
  }
  expect(mounted).toHaveBeenCalledTimes(7);
  expect(texts()).not.toContain('마을에 연결하지 못했어요');
});

test('탭이 안 보이거나, 백그라운드이거나, 교차 매칭·미디어 확장 중이면 visible:false', () => {
  render();
  ready();
  const last = () => sentOf('visible').pop().value;
  act(() => appStateListeners.forEach(f => f('background')));
  expect(last()).toBe(false);
  act(() => appStateListeners.forEach(f => f('active')));
  expect(last()).toBe(true);
  act(() => useVillageStore.getState().setVisible(false));
  expect(last()).toBe(false);
  act(() => useVillageStore.getState().setVisible(true));
  act(() => useCrossLinkStore.setState({ phase: 'talk' }));
  expect(last()).toBe(false);
  act(() => useCrossLinkStore.setState({ phase: 'idle' }));
  expect(last()).toBe(true);
  act(() => useMediaStore.setState({ expanded: true }));
  expect(last()).toBe(false);
  act(() => useMediaStore.setState({ expanded: false }));
  expect(last()).toBe(true);
});

test('JSON 이 아니거나 모르는 메시지는 무시', () => {
  render();
  for (const data of [
    'nope',
    'null',
    '3',
    '{"type":"zzz"}',
    '{"type":"fullscreen","value":"yes"}',
  ]) {
    expect(() => post(data)).not.toThrow();
  }
  expect(useVillageStore.getState().full).toBe(false);
  expect(injectJavaScript).not.toHaveBeenCalled();
});

test('허용되지 않은 주소 이동은 막힘', () => {
  render();
  const allow = (url: string) => web().onShouldStartLoadWithRequest({ url });
  expect(allow('https://socket.jihun.site/village/?who=ohs')).toBe(true);
  expect(allow('about:blank')).toBe(true);
  expect(allow('https://socket.jihun.site/other')).toBe(false);
  expect(allow('https://socket.jihun.site.evil.com/village/')).toBe(false);
  expect(allow('https://example.com/')).toBe(false);
  expect(allow('http://socket.jihun.site/village/')).toBe(false);
  expect(allow('intent://x')).toBe(false);
  // 목록에 안 맞는 주소는 라이브러리가 외부 앱으로 열어 버리므로, 전부 위 판정을 거치게 둔다
  expect(web().originWhitelist).toEqual(['*']);
  expect(web().setSupportMultipleWindows).toBe(false);
  expect(web().allowFileAccess).toBe(false);
});

test('불러오기 실패 → 안내와 다시 시도, 전체 화면 해제', () => {
  render();
  act(() => useVillageStore.getState().setFull(true));
  act(() => web().onError({ nativeEvent: { description: 'net::ERR_FAILED' } }));
  expect(texts()).toContain('마을에 연결하지 못했어요');
  expect(texts()).toContain('net::ERR_FAILED');
  expect(texts()).toContain('다시 시도');
  expect(useVillageStore.getState().full).toBe(false);
  act(() => r.root.findByType(TouchableOpacity).props.onPress());
  expect(mounted).toHaveBeenCalledTimes(2);
  expect(texts()).not.toContain('마을에 연결하지 못했어요');

  act(() => web().onHttpError({ nativeEvent: { statusCode: 200, description: '' } }));
  expect(texts()).not.toContain('마을에 연결하지 못했어요');
  act(() => web().onHttpError({ nativeEvent: { statusCode: 502, description: 'Bad Gateway' } }));
  expect(texts()).toContain('HTTP 502 Bad Gateway');
});

test('탭이 안 보일 때 온 fullscreen:true 는 무시하고, false 는 언제나 받음', () => {
  render();
  ready();
  act(() => useVillageStore.getState().setVisible(false));
  post({ type: 'fullscreen', value: true });
  expect(useVillageStore.getState().full).toBe(false);
  act(() => useVillageStore.getState().setFull(true));
  post({ type: 'fullscreen', value: false });
  expect(useVillageStore.getState().full).toBe(false);
});

// ── 새로 고침 ────────────────────────────────────────────────────────────────
const HOUR = 60 * 60 * 1000;
const ERROR_TITLE = '마을에 연결하지 못했어요';
const pass = (ms: number) => act(() => void jest.advanceTimersByTime(ms));
const show = (v: boolean) => act(() => useVillageStore.getState().setVisible(v));
const renderTimed = () => {
  jest.useFakeTimers();
  render();
};

test('6시간 넘은 페이지는 탭이 다시 보일 때 새로 만듦', () => {
  renderTimed();
  ready();
  show(false);
  pass(6 * HOUR);
  show(true);
  expect(mounted).toHaveBeenCalledTimes(1);
  show(false);
  pass(1);
  expect(mounted).toHaveBeenCalledTimes(1);
  show(true);
  expect(mounted).toHaveBeenCalledTimes(2);
  // 새 페이지의 ready 를 기다렸다가 마지막 값을 다시 보낸다
  injectJavaScript.mockClear();
  act(() => useWeatherStore.setState({ data: weather(3) }));
  expect(injectJavaScript).not.toHaveBeenCalled();
  ready();
  expect(sentOf('visible')).toEqual([{ type: 'visible', value: true }]);
  // 나이는 새로 만든 때부터 다시 센다
  show(false);
  pass(HOUR);
  show(true);
  expect(mounted).toHaveBeenCalledTimes(2);
});

test('앱이 백그라운드에서 돌아올 때도 오래된 페이지를 새로 만듦', () => {
  renderTimed();
  ready();
  act(() => appStateListeners.forEach(f => f('background')));
  pass(7 * HOUR);
  act(() => appStateListeners.forEach(f => f('active')));
  expect(mounted).toHaveBeenCalledTimes(2);
});

test('ready 가 없고 20초가 지났으면 다시 보일 때 새로 만듦', () => {
  useVillageStore.setState({ visible: false });
  renderTimed();
  pass(19_999);
  show(true);
  expect(mounted).toHaveBeenCalledTimes(1);
  show(false);
  pass(1);
  expect(texts()).not.toContain(ERROR_TITLE);
  show(true);
  expect(mounted).toHaveBeenCalledTimes(2);
  expect(texts()).not.toContain(ERROR_TITLE);
});

test('ready 를 받은 새 페이지는 다시 보여도 그대로', () => {
  renderTimed();
  ready();
  show(false);
  pass(HOUR);
  show(true);
  expect(mounted).toHaveBeenCalledTimes(1);
  pass(HOUR);
  expect(texts()).not.toContain(ERROR_TITLE);
});

test('오류 안내가 떠 있으면 다시 보일 때 새로 만듦', () => {
  renderTimed();
  ready();
  act(() => web().onError({ nativeEvent: { description: 'net::ERR_FAILED' } }));
  show(false);
  show(true);
  expect(mounted).toHaveBeenCalledTimes(2);
  expect(texts()).not.toContain(ERROR_TITLE);
});

test('반복 종료로 내려 둔 WebView 도 다시 보이면 새로 만듦', () => {
  renderTimed();
  for (let i = 0; i < 4; i++) crash();
  expect(r.root.findAllByType(WebView)).toHaveLength(0);
  show(false);
  show(true);
  expect(r.root.findAllByType(WebView)).toHaveLength(1);
  expect(texts()).not.toContain(ERROR_TITLE);
});

test('보이는 동안과 전체 화면에서는 새로 만들지 않음', () => {
  renderTimed();
  ready();
  pass(12 * HOUR);
  act(() => web().onError({ nativeEvent: { description: 'x' } }));
  expect(mounted).toHaveBeenCalledTimes(1);
  act(() => useVillageStore.getState().setFull(true));
  act(() => appStateListeners.forEach(f => f('background')));
  act(() => appStateListeners.forEach(f => f('active')));
  expect(mounted).toHaveBeenCalledTimes(1);
});

test('보이는 채로 20초 동안 ready 가 없으면 안내, 늦게 온 ready 는 안내를 지움', () => {
  renderTimed();
  pass(19_999);
  expect(texts()).not.toContain(ERROR_TITLE);
  pass(1);
  expect(texts()).toContain(ERROR_TITLE);
  expect(texts()).toContain('다시 시도');
  expect(mounted).toHaveBeenCalledTimes(1);
  ready();
  expect(texts()).not.toContain(ERROR_TITLE);
  expect(mounted).toHaveBeenCalledTimes(1);
});

test('안내의 다시 시도로 새로 만든 페이지도 20초를 다시 셈', () => {
  renderTimed();
  pass(20_000);
  retry();
  expect(mounted).toHaveBeenCalledTimes(2);
  expect(texts()).not.toContain(ERROR_TITLE);
  pass(19_999);
  expect(texts()).not.toContain(ERROR_TITLE);
  pass(1);
  expect(texts()).toContain(ERROR_TITLE);
});

test('안 보이는 동안에는 20초 안내를 띄우지 않고, 늦은 ready 는 불러오기 오류를 지우지 않음', () => {
  useVillageStore.setState({ visible: false });
  renderTimed();
  pass(HOUR);
  expect(texts()).not.toContain(ERROR_TITLE);
  act(() => web().onError({ nativeEvent: { description: 'net::ERR_FAILED' } }));
  ready();
  expect(texts()).toContain('net::ERR_FAILED');
});

test('decree 메시지로 일하는 중 표시가 켜지고 꺼짐', () => {
  render();
  ready();
  expect(useVillageStore.getState().working).toBe(false);
  post({ type: 'decree', active: true });
  expect(useVillageStore.getState().working).toBe(true);
  post({ type: 'decree', active: 'yes' });
  expect(useVillageStore.getState().working).toBe(true);
  post({ type: 'decree', active: false });
  expect(useVillageStore.getState().working).toBe(false);
});

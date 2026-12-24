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
import type { WeatherData } from '../src/types';

/* eslint-disable @typescript-eslint/no-require-imports */
jest.mock('react-native-webview', () => {
  const R = require('react');
  const { View } = require('react-native');
  const injectJavaScript = jest.fn();
  const reload = jest.fn();
  const Mock = R.forwardRef((props: object, ref: unknown) => {
    R.useImperativeHandle(ref, () => ({ injectJavaScript, reload }));
    return <View {...props} />;
  });
  return { __esModule: true, WebView: Mock, default: Mock, handle: { injectJavaScript, reload } };
});
jest.mock('react-native-geolocation-service', () => ({}));

const { injectJavaScript, reload } = require('react-native-webview').handle;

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
  injectJavaScript.mockClear();
  reload.mockClear();
});

afterEach(() => {
  act(() => r.unmount());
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

test('주소에 who=ohs&theme=hacker 가 들어가고, 전체 화면을 오가도 source 는 그대로', () => {
  render();
  const source = web().source;
  expect(source.uri).toBe(
    'https://socket.jihun.site/village/?who=ohs&theme=hacker&mode=manage&layout=compact',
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

test('날씨가 없으면 weather 는 보내지 않고, 일출·일몰이 없어도 보냄', () => {
  render();
  ready();
  expect(sentOf('weather')).toEqual([]);
  const data = weather(5);
  act(() => useWeatherStore.setState({ data: { ...data, daily: {} as WeatherData['daily'] } }));
  expect(sentOf('weather')).toEqual([
    { type: 'weather', temp: 5, code: 3, city: 'GWANGJU', lat: 35.16, lon: 126.85 },
  ]);
});

test('새로 불러온 뒤 두 번째 ready 에 마지막 값을 다시 보냄', () => {
  render();
  ready();
  post({ type: 'fullscreen', value: true });
  act(() => web().onLoadStart());
  injectJavaScript.mockClear();
  act(() => useWeatherStore.setState({ data: weather(7) }));
  expect(injectJavaScript).not.toHaveBeenCalled();
  ready();
  expect(sentOf('weather')).toHaveLength(1);
  expect(sentOf('weather')[0].temp).toBe(7);
  expect(sentOf('visible')).toEqual([{ type: 'visible', value: true }]);
  expect(sentOf('layout')).toEqual([{ type: 'layout', value: 'full' }]);
});

test('탭이 안 보이거나, 백그라운드이거나, 교차 매칭 중이면 visible:false', () => {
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

test('불러오기 실패 → 안내와 RETRY, 전체 화면 해제', () => {
  render();
  act(() => useVillageStore.getState().setFull(true));
  act(() => web().onError({ nativeEvent: { description: 'net::ERR_FAILED' } }));
  expect(texts()).toContain('VILLAGE :: 연결 실패');
  expect(texts()).toContain('net::ERR_FAILED');
  expect(useVillageStore.getState().full).toBe(false);
  act(() => r.root.findByType(TouchableOpacity).props.onPress());
  expect(reload).toHaveBeenCalledTimes(1);
  expect(texts()).not.toContain('VILLAGE :: 연결 실패');

  act(() => web().onHttpError({ nativeEvent: { statusCode: 200, description: '' } }));
  expect(texts()).not.toContain('VILLAGE :: 연결 실패');
  act(() => web().onHttpError({ nativeEvent: { statusCode: 502, description: 'Bad Gateway' } }));
  expect(texts()).toContain('HTTP 502 Bad Gateway');
});

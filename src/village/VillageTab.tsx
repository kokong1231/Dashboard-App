import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import GlowBox from '@/components/GlowBox';
import { COLORS, FONTS, RADIUS, SPACING } from '@/theme';
import { useCrossLinkStore } from '@/store/useCrossLinkStore';
import { useMediaStore } from '@/store/useMediaStore';
import { useWeatherStore } from '@/store/useWeatherStore';
import { WeatherData } from '@/types';
import { useVillageStore } from './useVillageStore';
import { VILLAGE_THEME, VILLAGE_URL, VILLAGE_WHO } from './config';

// 한 번만 만든다 — source 가 바뀌면 WebView 가 다시 불러오므로, 배치 전환은 브리지로 알린다
const SOURCE = {
  uri: `${VILLAGE_URL}?who=${VILLAGE_WHO}&theme=${VILLAGE_THEME}&mode=manage&layout=compact`,
};

// 렌더러가 이 시간 안에 이만큼 넘게 죽으면 더는 새로 만들지 않고 안내를 띄운다
const CRASH_WINDOW_MS = 60_000;
const CRASH_LIMIT = 3;

type OutMessage =
  | {
      type: 'weather';
      temp: number;
      code: number;
      sunrise?: string;
      sunset?: string;
      city: string;
      lat: number;
      lon: number;
    }
  | { type: 'visible'; value: boolean }
  | { type: 'layout'; value: 'compact' | 'full' };

function weatherMessage(data: WeatherData | null): OutMessage | null {
  const temp = data?.current?.temperature_2m;
  const code = data?.current?.weather_code;
  if (!data || typeof temp !== 'number' || typeof code !== 'number') return null;
  return {
    type: 'weather',
    temp,
    code,
    sunrise: data.daily?.sunrise?.[0],
    sunset: data.daily?.sunset?.[0],
    city: data.location.city,
    lat: data.location.latitude,
    lon: data.location.longitude,
  };
}

function parseMessage(raw: string): { type?: unknown; value?: unknown } | null {
  try {
    const msg = JSON.parse(raw);
    return msg && typeof msg === 'object' ? msg : null;
  } catch {
    return null;
  }
}

/** 마을 탭: 서버의 마을 페이지를 띄우고 날씨·표시 상태·배치를 알려 준다 */
function VillageTab() {
  const webRef = useRef<WebView<object>>(null);
  const [error, setError] = useState<string | null>(null);
  // 값이 바뀌면 WebView 를 새로 만든다
  const [generation, setGeneration] = useState(0);
  /** 렌더러가 반복해서 죽어 WebView 를 내려 둔 상태 */
  const [dead, setDead] = useState(false);
  const crashes = useRef<number[]>([]);
  const full = useVillageStore(s => s.full);
  const setFull = useVillageStore(s => s.setFull);
  const tabVisible = useVillageStore(s => s.visible);
  const takeover = useCrossLinkStore(s => s.phase !== 'idle');
  const mediaExpanded = useMediaStore(s => s.expanded);
  const data = useWeatherStore(s => s.data);
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background');

  // ── RN → 페이지 ────────────────────────────────────────────────────────────
  // 종류별 마지막 값만 들고 있다가, 페이지가 ready 를 알릴 때마다 다시 보낸다
  const ready = useRef(false);
  const latest = useRef<Partial<Record<OutMessage['type'], OutMessage>>>({});
  const inject = useCallback((msg: OutMessage) => {
    webRef.current?.injectJavaScript(
      `window.villageBridge&&window.villageBridge.receive(${JSON.stringify(msg)});true;`,
    );
  }, []);
  const send = useCallback(
    (msg: OutMessage) => {
      latest.current[msg.type] = msg;
      if (ready.current) inject(msg);
    },
    [inject],
  );

  useEffect(() => {
    const msg = weatherMessage(data);
    if (msg) send(msg);
  }, [data, send]);

  const visible = tabVisible && appActive && !takeover && !mediaExpanded;
  useEffect(() => send({ type: 'visible', value: visible }), [visible, send]);

  useEffect(() => send({ type: 'layout', value: full ? 'full' : 'compact' }), [full, send]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', st => setAppActive(st !== 'background'));
    return () => sub.remove();
  }, []);

  // ── 전체 화면 해제 ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!full) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setFull(false);
      return true;
    });
    return () => sub.remove();
  }, [full, setFull]);
  useEffect(() => () => setFull(false), [setFull]);

  // ── 페이지 → RN ────────────────────────────────────────────────────────────
  const onMessage = (e: WebViewMessageEvent) => {
    const msg = parseMessage(e.nativeEvent.data);
    if (msg?.type === 'fullscreen' && typeof msg.value === 'boolean') setFull(msg.value);
    else if (msg?.type === 'ready') {
      ready.current = true;
      Object.values(latest.current).forEach(inject);
    }
  };

  // 새 WebView 의 페이지가 ready 를 알릴 때까지는 모아 두기만 한다.
  // onLoadStart 는 # 이동·pushState 에도 불려서(그때는 ready 가 다시 오지 않는다) 쓰지 않는다
  const remount = () => {
    ready.current = false;
    setGeneration(g => g + 1);
  };

  const retry = () => {
    crashes.current = [];
    setDead(false);
    setError(null);
    remount();
  };

  // 태블릿을 오래 켜 두면 안드로이드가 렌더러를 종료할 수 있다 — 그대로 두면 빈 화면
  const onRenderProcessGone = () => {
    const now = Date.now();
    crashes.current = [...crashes.current.filter(t => now - t < CRASH_WINDOW_MS), now];
    setFull(false);
    if (crashes.current.length > CRASH_LIMIT) {
      ready.current = false;
      setDead(true);
      setError('마을 화면이 반복해서 종료됐어요');
    } else {
      remount();
    }
  };

  // 페이지의 닫기 버튼이 없는 화면이므로 전체 화면도 함께 푼다
  const fail = (reason: string) => {
    setError(reason);
    setFull(false);
  };

  return (
    <GlowBox style={styles.box} noPadding>
      {/* 타입 인자가 없으면 13.17 의 선언(P = undefined)에선 props 가 never 가 된다 */}
      {!dead && (
        <WebView<object>
          key={generation}
          ref={webRef}
          source={SOURCE}
          style={styles.webview}
          // 목록에 안 맞는 주소는 라이브러리가 외부 앱으로 열어 버리므로, 전부 받아 아래에서 막는다
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={({ url }) =>
            url.startsWith(VILLAGE_URL) || url === 'about:blank'
          }
          javaScriptEnabled
          domStorageEnabled
          setSupportMultipleWindows={false}
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          textZoom={100}
          nestedScrollEnabled
          overScrollMode="never"
          androidLayerType="hardware"
          onMessage={onMessage}
          onRenderProcessGone={onRenderProcessGone}
          onError={e => fail(e.nativeEvent.description)}
          onHttpError={e => {
            const { statusCode, description } = e.nativeEvent;
            if (statusCode >= 400) fail(`HTTP ${statusCode} ${description}`.trim());
          }}
        />
      )}
      {error !== null && (
        <View style={styles.errorOverlay}>
          <Text style={styles.errorTitle}>마을에 연결하지 못했어요</Text>
          <Text style={styles.errorBody}>{error}</Text>
          <TouchableOpacity style={styles.retry} onPress={retry} hitSlop={8} activeOpacity={0.8}>
            <Text style={styles.retryText}>다시 시도</Text>
          </TouchableOpacity>
        </View>
      )}
    </GlowBox>
  );
}

export default memo(VillageTab);

const styles = StyleSheet.create({
  box: { flex: 1 },
  webview: { flex: 1, backgroundColor: COLORS.surface },
  errorOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    backgroundColor: COLORS.surface,
  },
  errorTitle: {
    fontFamily: FONTS.sansMedium,
    fontSize: FONTS.sizes.sm,
    fontWeight: '700',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  errorBody: {
    fontFamily: FONTS.sans,
    fontSize: FONTS.sizes.xs,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  retry: {
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 6,
    backgroundColor: COLORS.primary,
  },
  retryText: {
    fontFamily: FONTS.sansMedium,
    fontSize: FONTS.sizes.xs,
    fontWeight: '700',
    color: COLORS.textOnPrimary,
  },
});

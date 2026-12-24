import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import GlowBox from '@/components/GlowBox';
import { COLORS, FONTS, SPACING } from '@/theme';
import { useCrossLinkStore } from '@/store/useCrossLinkStore';
import { useWeatherStore } from '@/store/useWeatherStore';
import { WeatherData } from '@/types';
import { useVillageStore } from './useVillageStore';
import { VILLAGE_THEME, VILLAGE_URL, VILLAGE_WHO } from './config';

// 한 번만 만든다 — source 가 바뀌면 WebView 가 다시 불러오므로, 배치 전환은 브리지로 알린다
const SOURCE = {
  uri: `${VILLAGE_URL}?who=${VILLAGE_WHO}&theme=${VILLAGE_THEME}&mode=manage&layout=compact`,
};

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
  const webRef = useRef<WebView>(null);
  const [error, setError] = useState<string | null>(null);
  const full = useVillageStore(s => s.full);
  const setFull = useVillageStore(s => s.setFull);
  const tabVisible = useVillageStore(s => s.visible);
  const takeover = useCrossLinkStore(s => s.phase !== 'idle');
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

  const visible = tabVisible && appActive && !takeover;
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

  // 페이지의 닫기 버튼이 없는 화면이므로 전체 화면도 함께 푼다
  const fail = (reason: string) => {
    setError(reason);
    setFull(false);
  };

  return (
    <GlowBox style={styles.box} noPadding>
      <WebView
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
        onLoadStart={() => {
          ready.current = false;
        }}
        onMessage={onMessage}
        onError={e => fail(e.nativeEvent.description)}
        onHttpError={e => {
          const { statusCode, description } = e.nativeEvent;
          if (statusCode >= 400) fail(`HTTP ${statusCode} ${description}`.trim());
        }}
      />
      {error !== null && (
        <View style={styles.errorOverlay}>
          <Text style={styles.errorTitle}>VILLAGE :: 연결 실패</Text>
          <Text style={styles.errorBody}>{error}</Text>
          <TouchableOpacity
            onPress={() => {
              setError(null);
              webRef.current?.reload();
            }}
            hitSlop={8}
          >
            <Text style={styles.retry}>[ RETRY ]</Text>
          </TouchableOpacity>
        </View>
      )}
    </GlowBox>
  );
}

export default memo(VillageTab);

const styles = StyleSheet.create({
  box: { flex: 1 },
  webview: { flex: 1, backgroundColor: COLORS.background },
  errorOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
    backgroundColor: COLORS.background,
  },
  errorTitle: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.sm,
    color: COLORS.amber,
    letterSpacing: 1,
  },
  errorBody: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs,
    color: COLORS.greenDim,
    textAlign: 'center',
  },
  retry: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.sm,
    color: COLORS.greenBright,
    fontWeight: '700',
  },
});

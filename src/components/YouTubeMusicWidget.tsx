import React, { memo, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WebView, WebViewNavigation } from 'react-native-webview';
import GlowBox from './GlowBox';
import PulseText from './PulseText';
import { COLORS, FONTS, SPACING } from '@/theme';

const YT_MUSIC_URL = 'https://music.youtube.com/';

// 이 정도 로드되면 화면이 이미 보이므로 오버레이를 걷는다
const READY_PROGRESS = 0.6;
// 로드 완료 신호가 끝내 안 와도 이 시간 뒤에는 오버레이를 걷는다
const OVERLAY_TIMEOUT_MS = 8000;

// 기본 Android WebView UA 에는 "; wv" 토큰이 붙어 Google 이 로그인/일부 기능을 막는다.
// 일반 모바일 Chrome UA 로 위장해 모바일 레이아웃 + 로그인 가능성을 높인다.
const MOBILE_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

function YouTubeMusicWidget() {
  const webRef = useRef<WebView>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  // YT Music 은 SPA + 스트리밍이라 페이지가 떠 있는 동안에도 onLoadStart 가 계속 오고
  // onLoadEnd 가 짝지어 오지 않는다. 그래서 오버레이는 "명시적으로 새로 여는 동안"에만
  // 띄우고(첫 로드·홈·새로고침), 내용이 보일 만큼 로드되면 바로 내린다.
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!isLoading) return;
    const id = setTimeout(() => setIsLoading(false), OVERLAY_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [isLoading]);

  const onNavChange = (nav: WebViewNavigation) => setCanGoBack(nav.canGoBack);

  const controls = (
    <View style={styles.controls}>
      <TouchableOpacity disabled={!canGoBack} onPress={() => webRef.current?.goBack()} hitSlop={8}>
        <Text style={[styles.ctrl, !canGoBack && styles.ctrlDisabled]}>[◀]</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => {
          setIsLoading(true);
          webRef.current?.injectJavaScript(`window.location.href='${YT_MUSIC_URL}';true;`);
        }}
        hitSlop={8}
      >
        <Text style={styles.ctrl}>[⌂]</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => {
          setIsLoading(true);
          webRef.current?.reload();
        }}
        hitSlop={8}
      >
        <Text style={styles.ctrl}>[↻]</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <GlowBox title="♫ YT_MUSIC" titleRight={controls} style={styles.box} noPadding>
      <WebView
        ref={webRef}
        source={{ uri: YT_MUSIC_URL }}
        userAgent={MOBILE_CHROME_UA}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
        thirdPartyCookiesEnabled
        sharedCookiesEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsFullscreenVideo={false}
        setSupportMultipleWindows={false}
        nestedScrollEnabled
        overScrollMode="never"
        onLoadProgress={e => {
          if (e.nativeEvent.progress >= READY_PROGRESS) setIsLoading(false);
        }}
        onLoadEnd={() => setIsLoading(false)}
        onNavigationStateChange={onNavChange}
      />
      {isLoading && (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <PulseText style={styles.loading} duration={600}>
            {'> TUNING IN...'}
          </PulseText>
        </View>
      )}
    </GlowBox>
  );
}

export default memo(YouTubeMusicWidget);

const styles = StyleSheet.create({
  box: { flex: 1 },
  webview: { flex: 1, backgroundColor: COLORS.background },
  controls: { flexDirection: 'row', gap: SPACING.sm },
  ctrl: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs,
    color: COLORS.greenDim,
    letterSpacing: 1,
  },
  ctrlDisabled: { color: COLORS.greenFaint },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.85)',
  },
  loading: { fontFamily: FONTS.mono, color: COLORS.amber, fontSize: FONTS.sizes.sm },
});

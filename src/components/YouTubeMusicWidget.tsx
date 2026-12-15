import React, { memo, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WebView, WebViewNavigation } from 'react-native-webview';
import GlowBox from './GlowBox';
import PulseText from './PulseText';
import { COLORS, FONTS, SPACING } from '@/theme';

const YT_MUSIC_URL = 'https://music.youtube.com/';

// 기본 Android WebView UA 에는 "; wv" 토큰이 붙어 Google 이 로그인/일부 기능을 막는다.
// 일반 모바일 Chrome UA 로 위장해 모바일 레이아웃 + 로그인 가능성을 높인다.
const MOBILE_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

function YouTubeMusicWidget() {
  const webRef = useRef<WebView>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [canGoBack, setCanGoBack] = useState(false);

  const onNavChange = (nav: WebViewNavigation) => setCanGoBack(nav.canGoBack);

  const controls = (
    <View style={styles.controls}>
      <TouchableOpacity disabled={!canGoBack} onPress={() => webRef.current?.goBack()} hitSlop={8}>
        <Text style={[styles.ctrl, !canGoBack && styles.ctrlDisabled]}>[◀]</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() =>
          webRef.current?.injectJavaScript(`window.location.href='${YT_MUSIC_URL}';true;`)
        }
        hitSlop={8}
      >
        <Text style={styles.ctrl}>[⌂]</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => webRef.current?.reload()} hitSlop={8}>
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
        onLoadStart={() => setIsLoading(true)}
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

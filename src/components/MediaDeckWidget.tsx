import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, Text, TextStyle, TouchableOpacity, View } from 'react-native';
import { WebView, WebViewMessageEvent, WebViewNavigation } from 'react-native-webview';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import GlowBox from './GlowBox';
import PulseText from './PulseText';
import DecodeText from './DecodeText';
import EqualizerBars from './EqualizerBars';
import { COLORS, FONTS, SPACING } from '@/theme';
import {
  MEDIA_SERVICES,
  MediaService,
  getMediaService,
  userAgentFor,
} from '@/constants/mediaServices';
import { MEDIA_PROBE_JS, parseProbeMessage } from '@/utils/mediaProbe';
import { formatElapsed } from '@/utils/mediaStats';
import { useMediaStore } from '@/store/useMediaStore';

const READY_PROGRESS = 0.6;
const OVERLAY_TIMEOUT_MS = 8000;

// ── Grid ──────────────────────────────────────────────────────────────────────

function ServiceTile({
  svc,
  index,
  onPress,
}: {
  svc: MediaService;
  index: number;
  onPress: () => void;
}) {
  return (
    <Animated.View entering={FadeInDown.duration(380).delay(60 * index)} style={styles.tileWrap}>
      <TouchableOpacity style={styles.tile} onPress={onPress} activeOpacity={0.6}>
        <View style={[styles.tileAccent, { backgroundColor: svc.color }]} />
        <Text style={[styles.tileGlyph, { textShadowColor: svc.color }]}>{svc.glyph}</Text>
        <DecodeText style={styles.tileCode} numberOfLines={1} delay={80 * index}>
          {svc.code}
        </DecodeText>
      </TouchableOpacity>
    </Animated.View>
  );
}

function ServiceGrid() {
  const open = useMediaStore(s => s.open);
  return (
    <View style={styles.gridRoot}>
      <Text style={styles.gridPrompt}>{'> SELECT CHANNEL_'}</Text>
      <View style={styles.grid}>
        {MEDIA_SERVICES.map((svc, i) => (
          <ServiceTile key={svc.id} svc={svc} index={i} onPress={() => open(svc.id)} />
        ))}
      </View>
    </View>
  );
}

// ── On-air strip ──────────────────────────────────────────────────────────────

function Elapsed({ since }: { since: string }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick(t => t + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return <Text style={styles.airTime}>{formatElapsed(since)}</Text>;
}

function OnAirStrip() {
  const now = useMediaStore(s => s.now);
  const muted = useMediaStore(s => s.muted);
  if (!now || (!now.playing && !now.title)) return null;
  const label = [now.title || '(UNTITLED)', now.artist].filter(Boolean).join(' — ');
  return (
    <Animated.View entering={FadeIn.duration(300)} style={styles.airStrip}>
      <EqualizerBars active={now.playing} height={10} />
      <Text style={[styles.airTag, !now.playing && styles.airTagIdle]}>
        {now.playing ? 'ON AIR' : 'PAUSED'}
      </Text>
      <DecodeText style={styles.airTitle} numberOfLines={1}>
        {label}
      </DecodeText>
      {muted && <Text style={styles.airMuted}>MUTED</Text>}
      {now.playing && <Elapsed since={now.since} />}
    </Animated.View>
  );
}

// ── Header control ────────────────────────────────────────────────────────────

/**
 * [아이콘] 형태의 헤더 버튼. ⤢ 같은 기호는 D2Coding 에 없어 대체 폰트로 그려지며
 * 폭·기준선이 달라지므로, 괄호와 아이콘을 따로 두고 아이콘을 고정 폭 박스 가운데에 놓는다.
 */
// 대체 폰트로 그려져 작고 아래로 처지는 기호 — 크기·위치를 보정한다
const FALLBACK_GLYPHS = new Set(['⤢', '⤡']);

function Ctrl({ icon, tone }: { icon: string; tone?: TextStyle }) {
  return (
    <View style={styles.ctrlRow}>
      <Text style={[styles.ctrl, tone]}>[</Text>
      <View style={styles.ctrlIconBox}>
        <Text
          style={[
            styles.ctrl,
            styles.ctrlIcon,
            FALLBACK_GLYPHS.has(icon) && styles.ctrlIconFix,
            tone,
          ]}
        >
          {icon}
        </Text>
      </View>
      <Text style={[styles.ctrl, tone]}>]</Text>
    </View>
  );
}

// ── Player ────────────────────────────────────────────────────────────────────

function ServicePlayer({ svc }: { svc: MediaService }) {
  const webRef = useRef<WebView>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const onProbe = useMediaStore(s => s.onProbe);
  const expanded = useMediaStore(s => s.expanded);
  const setExpanded = useMediaStore(s => s.setExpanded);
  const close = useMediaStore(s => s.close);
  const muted = useMediaStore(s => s.muted);
  const toggleMute = useMediaStore(s => s.toggleMute);
  const [askFull, setAskFull] = useState(false);

  // 음소거 상태를 페이지 안 모든 video/audio 에 반영 (프로브가 새 요소에도 계속 적용)
  const applyMute = useCallback(
    (m: boolean) =>
      webRef.current?.injectJavaScript(
        `window.__forceMute=${m};document.querySelectorAll('video,audio').forEach(function(e){e.muted=${m};});true;`,
      ),
    [],
  );
  useEffect(() => {
    applyMute(muted);
  }, [muted, applyMute]);

  useEffect(() => {
    if (!isLoading) return;
    const id = setTimeout(() => setIsLoading(false), OVERLAY_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [isLoading]);

  // 하드웨어 뒤로가기: 펼침 해제 → 웹 뒤로가기 순
  const canGoBackRef = useRef(canGoBack);
  useEffect(() => {
    canGoBackRef.current = canGoBack;
  }, [canGoBack]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (useMediaStore.getState().expanded) {
        setExpanded(false);
        return true;
      }
      if (canGoBackRef.current) {
        webRef.current?.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [setExpanded]);

  const onMessage = (e: WebViewMessageEvent) => {
    const msg = parseProbeMessage(e.nativeEvent.data);
    if (msg) onProbe(svc.id, msg);
  };

  const controls = (
    <View style={styles.controls}>
      <TouchableOpacity disabled={!canGoBack} onPress={() => webRef.current?.goBack()} hitSlop={8}>
        <Ctrl icon="◀" tone={canGoBack ? undefined : styles.ctrlDisabled} />
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => {
          setIsLoading(true);
          webRef.current?.reload();
        }}
        hitSlop={8}
      >
        <Ctrl icon="↻" />
      </TouchableOpacity>
      <TouchableOpacity onPress={toggleMute} hitSlop={8}>
        <Ctrl icon={muted ? 'MUTE' : 'VOL'} tone={muted ? styles.ctrlWarn : undefined} />
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => (expanded ? setExpanded(false) : setAskFull(true))}
        hitSlop={8}
      >
        <Ctrl icon={expanded ? '⤡' : '⤢'} tone={expanded ? styles.ctrlOn : undefined} />
      </TouchableOpacity>
      <TouchableOpacity onPress={close} hitSlop={8}>
        <Ctrl icon="▦" />
      </TouchableOpacity>
    </View>
  );

  return (
    <GlowBox title={`▶ MEDIA::${svc.code}`} titleRight={controls} style={styles.box} noPadding>
      <WebView
        ref={webRef}
        source={{ uri: svc.url }}
        userAgent={userAgentFor(svc)}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
        thirdPartyCookiesEnabled
        sharedCookiesEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        // 넷플릭스·디즈니+ 등 DRM(Widevine) 콘텐츠 재생 허용 — 없으면 보호된 콘텐츠 요청이 거부된다
        allowsProtectedMedia
        allowsFullscreenVideo={false}
        setSupportMultipleWindows={false}
        nestedScrollEnabled
        overScrollMode="never"
        injectedJavaScript={MEDIA_PROBE_JS}
        onMessage={onMessage}
        onLoadProgress={e => {
          if (e.nativeEvent.progress >= READY_PROGRESS) setIsLoading(false);
        }}
        onLoadEnd={() => {
          setIsLoading(false);
          applyMute(useMediaStore.getState().muted);
        }}
        onNavigationStateChange={(nav: WebViewNavigation) => {
          setCanGoBack(nav.canGoBack);
          const r = svc.promoRedirect;
          if (r && r.match.test(nav.url)) {
            webRef.current?.injectJavaScript(`location.replace(${JSON.stringify(r.to)}); true;`);
          }
        }}
      />
      <OnAirStrip />
      {askFull && (
        <Animated.View entering={FadeIn.duration(150)} style={styles.modalBackdrop}>
          <View style={styles.modal}>
            <DecodeText style={styles.modalTitle} duration={450}>
              {'> FULLSCREEN::REQUEST'}
            </DecodeText>
            <Text style={styles.modalBody}>
              {`${svc.code} 채널을 대시보드 전체로 확장합니다.\n뒤로가기 또는 [⤡] 로 복귀.`}
            </Text>
            <View style={styles.modalBtns}>
              <TouchableOpacity onPress={() => setAskFull(false)} hitSlop={8}>
                <Text style={styles.modalNo}>[ N ] 취소</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setAskFull(false);
                  setExpanded(true);
                }}
                hitSlop={8}
              >
                <Text style={styles.modalYes}>[ Y ] 전환</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Animated.View>
      )}
      {isLoading && (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <PulseText style={styles.loading} duration={600}>
            {`> TUNING IN ${svc.code}...`}
          </PulseText>
        </View>
      )}
    </GlowBox>
  );
}

// ── Root ──────────────────────────────────────────────────────────────────────

function MediaDeckWidget() {
  const serviceId = useMediaStore(s => s.serviceId);
  const svc = getMediaService(serviceId);

  if (svc) return <ServicePlayer key={svc.id} svc={svc} />;

  return (
    <GlowBox title="▶ MEDIA_DECK" titleRight={`${MEDIA_SERVICES.length} CH`} style={styles.box}>
      <ServiceGrid />
    </GlowBox>
  );
}

export default memo(MediaDeckWidget);

const styles = StyleSheet.create({
  box: { flex: 1 },
  webview: { flex: 1, backgroundColor: COLORS.background },

  // grid
  gridRoot: { flex: 1 },
  gridPrompt: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs,
    color: COLORS.greenDim,
    letterSpacing: 1,
    marginBottom: SPACING.sm,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -3 },
  tileWrap: { width: '33.333%', padding: 3 },
  tile: {
    aspectRatio: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: 'rgba(0,255,65,0.04)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  tileAccent: { position: 'absolute', top: 0, left: 0, right: 0, height: 2, opacity: 0.9 },
  tileGlyph: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xl,
    fontWeight: '700',
    color: COLORS.glyph,
    textShadowRadius: 10,
    textShadowOffset: { width: 0, height: 0 },
  },
  tileCode: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs - 2,
    color: COLORS.green,
    letterSpacing: 1,
  },

  // controls
  controls: { flexDirection: 'row', gap: SPACING.sm },
  ctrl: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs,
    color: COLORS.greenDim,
    letterSpacing: 1,
  },
  ctrlRow: { flexDirection: 'row', alignItems: 'center' },
  ctrlIconBox: { minWidth: 16, height: 18, alignItems: 'center', justifyContent: 'center' },
  ctrlIcon: {
    textAlign: 'center',
    includeFontPadding: false,
    textAlignVertical: 'center',
    letterSpacing: 0,
  },
  ctrlIconFix: { fontSize: FONTS.sizes.xs + 4, transform: [{ translateY: -4 }] },
  ctrlOn: { color: COLORS.greenBright },
  ctrlWarn: { color: COLORS.amber },
  ctrlDisabled: { color: COLORS.greenFaint },

  // on air
  airStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 5,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: 'rgba(0,20,6,0.95)',
  },
  airTag: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs - 2,
    fontWeight: '700',
    color: COLORS.background,
    backgroundColor: COLORS.greenBright,
    paddingHorizontal: 4,
    letterSpacing: 1,
  },
  airTagIdle: { backgroundColor: COLORS.amber },
  airTitle: { flex: 1, fontFamily: FONTS.mono, fontSize: FONTS.sizes.xs, color: COLORS.white },
  airMuted: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs - 2,
    color: COLORS.amber,
    letterSpacing: 1,
  },
  airTime: { fontFamily: FONTS.mono, fontSize: FONTS.sizes.xs, color: COLORS.greenDim },

  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.78)',
  },
  modal: {
    width: '82%',
    maxWidth: 360,
    borderWidth: 1,
    borderColor: COLORS.borderBright,
    backgroundColor: COLORS.panel,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  modalTitle: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.sm,
    color: COLORS.greenBright,
    letterSpacing: 1,
  },
  modalBody: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs,
    color: COLORS.white,
    lineHeight: 19,
  },
  modalBtns: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.lg,
    marginTop: SPACING.xs,
  },
  modalNo: { fontFamily: FONTS.mono, fontSize: FONTS.sizes.sm, color: COLORS.greenDim },
  modalYes: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.sm,
    color: COLORS.greenBright,
    fontWeight: '700',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.85)',
  },
  loading: { fontFamily: FONTS.mono, color: COLORS.amber, fontSize: FONTS.sizes.sm },
});

import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView, WebViewMessageEvent, WebViewNavigation } from 'react-native-webview';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import GlowBox from './GlowBox';
import EqualizerBars from './EqualizerBars';
import { COLORS, FONTS, RADIUS, SHADOWS, SPACING } from '@/theme';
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
    <Animated.View
      entering={FadeInDown.springify()
        .damping(16)
        .delay(50 * index)}
      style={styles.tileWrap}
    >
      <TouchableOpacity style={styles.tile} onPress={onPress} activeOpacity={0.75}>
        <View style={[styles.icon, { backgroundColor: svc.color, shadowColor: svc.color }]}>
          <Text style={styles.iconGlyph}>{svc.glyph}</Text>
        </View>
        <Text style={styles.tileName} numberOfLines={1}>
          {svc.name}
        </Text>
      </TouchableOpacity>
    </Animated.View>
  );
}

function ServiceGrid() {
  const open = useMediaStore(s => s.open);
  return (
    <View style={styles.grid}>
      {MEDIA_SERVICES.map((svc, i) => (
        <ServiceTile key={svc.id} svc={svc} index={i} onPress={() => open(svc.id)} />
      ))}
    </View>
  );
}

// ── Now playing bar ───────────────────────────────────────────────────────────

function Elapsed({ since }: { since: string }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick(t => t + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return <Text style={styles.npTime}>{formatElapsed(since)}</Text>;
}

function NowPlayingBar() {
  const now = useMediaStore(s => s.now);
  const muted = useMediaStore(s => s.muted);
  if (!now || (!now.playing && !now.title)) return null;
  return (
    <Animated.View entering={FadeIn.duration(300)} style={styles.npBar}>
      <View style={[styles.npBadge, !now.playing && styles.npBadgeIdle]}>
        <EqualizerBars active={now.playing} height={11} color={COLORS.textOnPrimary} bars={3} />
        <Text style={styles.npBadgeText}>{now.playing ? '재생 중' : '일시정지'}</Text>
      </View>
      {muted && <Text style={styles.npMuted}>🔇 음소거</Text>}
      <View style={{ flex: 1 }}>
        <Text style={styles.npTitle} numberOfLines={1}>
          {now.title || '제목을 불러오는 중'}
        </Text>
        {!!now.artist && (
          <Text style={styles.npArtist} numberOfLines={1}>
            {now.artist}
          </Text>
        )}
      </View>
      {now.playing && <Elapsed since={now.since} />}
    </Animated.View>
  );
}

// ── Player ────────────────────────────────────────────────────────────────────

function IconBtn({
  label,
  onPress,
  disabled,
  active,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={[styles.iconBtn, active && styles.iconBtnActive, disabled && styles.iconBtnDisabled]}
    >
      <Text style={[styles.iconBtnText, active && { color: COLORS.textOnPrimary }]}>{label}</Text>
    </TouchableOpacity>
  );
}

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
      <IconBtn label="‹" onPress={() => webRef.current?.goBack()} disabled={!canGoBack} />
      <IconBtn
        label="↻"
        onPress={() => {
          setIsLoading(true);
          webRef.current?.reload();
        }}
      />
      <IconBtn
        label={expanded ? '⤡' : '⤢'}
        onPress={() => (expanded ? setExpanded(false) : setAskFull(true))}
        active={expanded}
      />
      <IconBtn label={muted ? '🔇' : '🔊'} onPress={toggleMute} active={muted} />
      <IconBtn label="✕" onPress={close} />
    </View>
  );

  return (
    <GlowBox title={svc.name} headerExtra={controls} style={styles.box} noPadding>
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
      <NowPlayingBar />
      {askFull && (
        <Animated.View entering={FadeIn.duration(180)} style={styles.modalBackdrop}>
          <Animated.View entering={ZoomIn.springify().damping(14)} style={styles.modal}>
            <Text style={styles.modalTitle}>전체화면으로 볼까요?</Text>
            <Text style={styles.modalBody}>
              {`${svc.name}을(를) 대시보드 전체 크기로 펼쳐요.\n뒤로가기나 ⤡ 버튼으로 돌아올 수 있어요.`}
            </Text>
            <View style={styles.modalBtns}>
              <TouchableOpacity style={styles.modalCancel} onPress={() => setAskFull(false)}>
                <Text style={styles.modalCancelText}>취소</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalOk}
                onPress={() => {
                  setAskFull(false);
                  setExpanded(true);
                }}
              >
                <Text style={styles.modalOkText}>전체화면</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        </Animated.View>
      )}
      {isLoading && (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <Animated.View
            entering={ZoomIn.springify()}
            style={[styles.loadingIcon, { backgroundColor: svc.color }]}
          >
            <Text style={styles.iconGlyph}>{svc.glyph}</Text>
          </Animated.View>
          <ActivityIndicator color={COLORS.primaryLighter} size="small" />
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
    <GlowBox title="미디어" titleRight={`${MEDIA_SERVICES.length}개 서비스`} style={styles.box}>
      <ServiceGrid />
    </GlowBox>
  );
}

export default memo(MediaDeckWidget);

const styles = StyleSheet.create({
  box: { flex: 1 },
  webview: { flex: 1, backgroundColor: COLORS.background },

  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -SPACING.xs },
  tileWrap: { width: '33.333%', padding: SPACING.xs },
  tile: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  icon: {
    width: 52,
    height: 52,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.5,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  iconGlyph: {
    fontFamily: FONTS.sansMedium,
    fontSize: FONTS.sizes.lg,
    fontWeight: '800',
    color: COLORS.white,
  },
  tileName: {
    fontFamily: FONTS.sansMedium,
    fontSize: FONTS.sizes.xs - 1,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },

  controls: { flexDirection: 'row', gap: 6 },
  iconBtn: {
    width: 30,
    height: 30,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surfaceHighlight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnActive: { backgroundColor: COLORS.primary },
  iconBtnDisabled: { opacity: 0.35 },
  iconBtnText: { fontFamily: FONTS.sans, fontSize: FONTS.sizes.md, color: COLORS.textSecondary },

  npBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    backgroundColor: COLORS.surfaceElevated,
    borderTopWidth: 1,
    borderTopColor: COLORS.divider,
  },
  npBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.primary,
  },
  npBadgeIdle: { backgroundColor: COLORS.surfaceHighlight },
  npBadgeText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textOnPrimary,
  },
  npMuted: { fontFamily: FONTS.sansMedium, fontSize: 11, fontWeight: '700', color: COLORS.warning },
  npTitle: {
    fontFamily: FONTS.sansMedium,
    fontSize: FONTS.sizes.xs,
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  npArtist: { fontFamily: FONTS.sans, fontSize: 11, color: COLORS.textHint },
  npTime: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.primaryLighter },

  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.md,
    backgroundColor: 'rgba(8,11,20,0.92)',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(8,11,20,0.72)',
  },
  modal: {
    width: '80%',
    maxWidth: 340,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    gap: SPACING.sm,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.primary,
    ...SHADOWS.elevated,
  },
  modalTitle: {
    fontFamily: FONTS.sansMedium,
    fontSize: FONTS.sizes.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  modalBody: {
    fontFamily: FONTS.sans,
    fontSize: FONTS.sizes.xs,
    color: COLORS.textSecondary,
    lineHeight: 19,
  },
  modalBtns: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  modalCancel: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceHighlight,
  },
  modalCancelText: {
    fontFamily: FONTS.sansMedium,
    fontSize: FONTS.sizes.xs,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  modalOk: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.primary,
  },
  modalOkText: {
    fontFamily: FONTS.sansMedium,
    fontSize: FONTS.sizes.xs,
    fontWeight: '700',
    color: COLORS.textOnPrimary,
  },
  loadingIcon: {
    width: 64,
    height: 64,
    borderRadius: RADIUS.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

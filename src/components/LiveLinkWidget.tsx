import React, { memo, useEffect, useMemo, useState } from 'react';
import {
  LayoutChangeEvent,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInRight,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import GlowBox from './GlowBox';
import DecodeText from './DecodeText';
import PulseText from './PulseText';
import EqualizerBars from './EqualizerBars';
import { COLORS, FONTS, SPACING } from '@/theme';
import { getMediaService } from '@/constants/mediaServices';
import { NowPlaying, MediaLogEntry, useMediaStore } from '@/store/useMediaStore';
import {
  LIVE_SYNC_MS,
  MY_WHO,
  NAMES,
  PARTNER_WHO,
  isPartnerStale,
  useLinkStore,
} from '@/store/useLinkStore';
import { computeStats, formatDuration, formatElapsed } from '@/utils/mediaStats';
import type { PersonInsight } from '@/api/mediaInsightApi';
import { startAmbient } from '@/utils/ambient';
import { useCrossLinkStore } from '@/store/useCrossLinkStore';
import BlinkCursor from './BlinkCursor';

// ── Small pieces ──────────────────────────────────────────────────────────────

function useTicker(ms: number) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setT(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return t;
}

function PresenceDot({ color, pulse }: { color: string; pulse: boolean }) {
  const o = useSharedValue(1);
  useEffect(() => {
    if (!pulse) {
      o.value = withTiming(1);
      return;
    }
    return startAmbient(
      o,
      withRepeat(
        withSequence(withTiming(0.2, { duration: 700 }), withTiming(1, { duration: 700 })),
        -1,
      ),
    );
  }, [pulse, o]);
  const st = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[styles.dot, { backgroundColor: color }, st]} />;
}

function ShareBar({ share, color }: { share: number; color: string }) {
  const [w, setW] = useState(0);
  const v = useSharedValue(0);
  useEffect(() => {
    v.value = withTiming(share, { duration: 900, easing: Easing.out(Easing.cubic) });
  }, [share, v]);
  const st = useAnimatedStyle(() => ({ width: v.value * w }));
  return (
    <View
      style={styles.barTrack}
      onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
    >
      <Animated.View style={[styles.barFill, { backgroundColor: color }, st]} />
    </View>
  );
}

/** 새 분석이 도착하면 카드 위를 한 번 훑고 지나가는 스캔 라인 */
function ScanSweep({ trigger }: { trigger: string | undefined }) {
  const y = useSharedValue(-1);
  const [h, setH] = useState(0);
  useEffect(() => {
    if (!trigger) return;
    y.value = 0;
    y.value = withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }, () => {
      y.value = -1;
    });
  }, [trigger, y]);
  const st = useAnimatedStyle(() => ({
    opacity: y.value < 0 ? 0 : 1 - y.value * 0.6,
    transform: [{ translateY: Math.max(0, y.value) * h }],
  }));
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={e => setH(e.nativeEvent.layout.height)}
    >
      <Animated.View style={[styles.sweep, st]} />
    </View>
  );
}

// ── Person card ───────────────────────────────────────────────────────────────

interface CardProps {
  who: string;
  isMe: boolean;
  now: NowPlaying | null;
  log: MediaLogEntry[];
  status: 'onair' | 'paused' | 'idle' | 'away' | 'offline';
  insight?: PersonInsight;
  /** 재생 미디어가 바뀌어 새 분석을 기다리는 중 */
  pending: boolean;
  tick: number;
  index: number;
}

const STATUS_META: Record<CardProps['status'], { label: string; color: string }> = {
  onair: { label: 'ON AIR', color: COLORS.greenBright },
  paused: { label: 'PAUSED', color: COLORS.amber },
  idle: { label: 'IDLE', color: COLORS.greenDim },
  away: { label: 'AFK', color: COLORS.amberDim },
  offline: { label: 'NO SIGNAL', color: COLORS.red },
};

function PersonCard({ who, isMe, now, log, status, insight, pending, tick, index }: CardProps) {
  const stats = useMemo(() => computeStats(log), [log]);
  const svc = getMediaService(now?.serviceId);
  const meta = STATUS_META[status];
  const showNow = now && (status === 'onair' || status === 'paused');

  return (
    <Animated.View entering={FadeInRight.duration(500).delay(120 * index)} style={styles.card}>
      <View style={styles.cardHead}>
        <Text style={[styles.whoTag, isMe ? styles.whoTagMe : styles.whoTagPartner]}>
          {`${NAMES[who] ?? who}${isMe ? '::ME' : ''}`}
        </Text>
        <PresenceDot color={meta.color} pulse={status === 'onair'} />
        <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
        <View style={{ flex: 1 }} />
        <Text style={styles.weekTotal}>
          {stats.totalSeconds >= 60
            ? `최근 7일 동안 ${formatDuration(stats.totalSeconds)} 감상`
            : '최근 7일 감상 기록 없음'}
        </Text>
      </View>

      {/* 지금 보는/듣는 것 */}
      {showNow && svc ? (
        <View style={styles.nowBox}>
          <View style={[styles.nowAccent, { backgroundColor: svc.color }]} />
          <View style={styles.nowRow}>
            <Text style={[styles.svcCode, { color: svc.color }]}>{svc.code}</Text>
            <EqualizerBars active={status === 'onair'} height={10} />
            <View style={{ flex: 1 }} />
            {status === 'onair' && (
              <Text style={styles.elapsed}>{formatElapsed(now!.since, tick)}</Text>
            )}
          </View>
          <DecodeText style={styles.nowTitle} numberOfLines={2}>
            {now!.title || '(제목 미상)'}
          </DecodeText>
          {!!now!.artist && (
            <Text style={styles.nowArtist} numberOfLines={1}>
              {now!.artist}
            </Text>
          )}
          {pending ? (
            <PulseText style={styles.nowNote} duration={600}>
              {'› 분석 중..'}
            </PulseText>
          ) : (
            !!insight?.nowNote && (
              <Animated.Text
                key={insight.nowNote}
                entering={FadeIn.duration(600)}
                style={styles.nowNote}
              >
                {`› ${insight.nowNote}`}
              </Animated.Text>
            )
          )}
        </View>
      ) : (
        <Text style={styles.nothing}>
          {status === 'offline' ? '> 링크 신호 없음' : '> 재생 중인 콘텐츠 없음'}
        </Text>
      )}

      {/* Claude 가 붙인 타이틀 */}
      {pending ? (
        <View style={styles.titleBlock}>
          <PulseText style={styles.analyzingText} duration={600}>
            {'분석 중..'}
          </PulseText>
        </View>
      ) : insight ? (
        <View style={styles.titleBlock}>
          <DecodeText style={styles.title} duration={900}>
            {`『${insight.title}』`}
          </DecodeText>
          <Text style={styles.tagline}>{insight.tagline}</Text>
          <View style={styles.traits}>
            {insight.traits.slice(0, 3).map(t => (
              <Text key={t} style={styles.trait}>{`#${t}`}</Text>
            ))}
          </View>
        </View>
      ) : null}

      {/* 최근 7일 서비스 비중 */}
      {stats.services.slice(0, 3).map(s => {
        const sv = getMediaService(s.serviceId);
        return (
          <View key={s.serviceId} style={styles.shareRow}>
            <Text style={styles.shareLabel}>{sv?.code ?? s.serviceId}</Text>
            <ShareBar share={s.share} color={COLORS.green} />
            <Text style={styles.sharePct}>{`${Math.round(s.share * 100)}%`}</Text>
          </View>
        );
      })}
    </Animated.View>
  );
}

// ── Cross-match ───────────────────────────────────────────────────────────────

/**
 * 둘의 취향 궁합. 새로 써질 땐 두 펫이 링크로 연결돼 대화하는 동안 한 글자씩 작성된다.
 */
function CrossMatch({ text, stamp }: { text: string; stamp: string }) {
  const phase = useCrossLinkStore(s => s.phase);
  const shown = useCrossLinkStore(s => s.shown);
  const crossText = useCrossLinkStore(s => s.text);
  const live = phase !== 'idle' && crossText === text;
  const waiting = live && (phase === 'summon' || phase === 'arrive');
  const writing = live && phase === 'talk';

  return (
    <Animated.View
      key={stamp}
      entering={FadeIn.duration(700)}
      style={[styles.together, live && styles.togetherLive]}
    >
      <View style={styles.togetherHead}>
        <Text style={styles.togetherTag}>{'⇄ CROSS-MATCH'}</Text>
        <View style={{ flex: 1 }} />
        {waiting ? (
          <PulseText style={styles.togetherState} duration={450}>
            {'LINKING jin.pet..'}
          </PulseText>
        ) : writing ? (
          <PulseText style={styles.togetherState} duration={700}>
            {'ohs ⇄ jin WRITING'}
          </PulseText>
        ) : null}
      </View>
      {waiting ? (
        <Text style={styles.togetherWait}>{'> 링크 연결 대기 중'}</Text>
      ) : writing ? (
        <Text style={styles.togetherText}>
          {text.slice(0, shown)}
          <BlinkCursor size={FONTS.sizes.xs} color={COLORS.cyan} char="▌" />
        </Text>
      ) : (
        <Text style={styles.togetherText}>{text}</Text>
      )}
    </Animated.View>
  );
}

// ── Widget ────────────────────────────────────────────────────────────────────

function statusOf(now: NowPlaying | null, presence: 'live' | 'wait' | 'unknown', stale: boolean) {
  if (stale) return 'offline' as const;
  if (now?.playing) return 'onair' as const;
  if (now?.title) return 'paused' as const;
  return presence === 'wait' ? ('away' as const) : ('idle' as const);
}

function agoLabel(iso: string | undefined, t: number) {
  if (!iso) return '—';
  const m = Math.floor((t - new Date(iso).getTime()) / 60000);
  return m < 1 ? 'JUST NOW' : `${m}M AGO`;
}

function LiveLinkWidget() {
  const tick = useTicker(1000);
  const myNow = useMediaStore(s => s.now);
  const myLog = useMediaStore(s => s.log);
  const connected = useLinkStore(s => s.connected);
  const partner = useLinkStore(s => s.partner);
  const insight = useLinkStore(s => s.insight);
  const analyzing = useLinkStore(s => s.analyzing);
  const pending = useLinkStore(s => s.pending);
  const error = useLinkStore(s => s.error);
  const nextAt = useLinkStore(s => s.nextInsightAt);
  const analyze = useLinkStore(s => s.analyze);

  const stale = isPartnerStale(partner, tick);
  const pick = (who: string) => insight?.people.find(p => p.who === who);
  const nextMin = nextAt ? Math.max(0, Math.ceil((nextAt - tick) / 60000)) : null;

  const right = (
    <View style={styles.headRight}>
      <PresenceDot color={connected ? COLORS.green : COLORS.red} pulse={connected} />
      <Text style={[styles.headRightText, !connected && { color: COLORS.red }]}>
        {connected ? `SYNC ${LIVE_SYNC_MS / 1000}s` : 'OFFLINE'}
      </Text>
    </View>
  );

  return (
    <GlowBox title="◉ LIVE::LINK" titleRight={right} style={styles.box} noPadding>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* 크로스 매치는 제일 위 */}
        {insight?.together ? (
          <CrossMatch text={insight.together} stamp={insight.generatedAt} />
        ) : null}

        {insight?.headline ? (
          <DecodeText style={styles.headline} numberOfLines={2}>
            {`> ${insight.headline}`}
          </DecodeText>
        ) : null}

        <View>
          <PersonCard
            who={MY_WHO}
            isMe
            now={myNow}
            log={myLog}
            status={statusOf(myNow, 'live', false)}
            insight={pick(MY_WHO)}
            pending={!!pending[MY_WHO]}
            tick={tick}
            index={0}
          />
          <PersonCard
            who={PARTNER_WHO}
            isMe={false}
            now={stale ? null : partner.now}
            log={partner.log}
            status={statusOf(partner.now, partner.presence, stale)}
            insight={pick(PARTNER_WHO)}
            pending={!!pending[PARTNER_WHO]}
            tick={tick}
            index={1}
          />
          <ScanSweep trigger={insight?.generatedAt} />
        </View>

        <View style={styles.footer}>
          {analyzing ? (
            <PulseText style={styles.footerBusy} duration={500}>
              {'> CLAUDE ANALYZING...'}
            </PulseText>
          ) : (
            <Text style={styles.footerText} numberOfLines={1}>
              {`ANALYSIS ${agoLabel(insight?.generatedAt, tick)}${
                nextMin != null ? ` · NEXT ${nextMin}M` : ''
              }`}
            </Text>
          )}
          <View style={{ flex: 1 }} />
          <TouchableOpacity onPress={() => analyze(true)} disabled={analyzing} hitSlop={8}>
            <Text style={[styles.rescan, analyzing && { color: COLORS.greenFaint }]}>
              [RE-SCAN]
            </Text>
          </TouchableOpacity>
        </View>
        {!!error && <Text style={styles.error}>{`! ${error}`}</Text>}
      </ScrollView>
    </GlowBox>
  );
}

export default memo(LiveLinkWidget);

// ── Styles ────────────────────────────────────────────────────────────────────

const mono = FONTS.mono;

const styles = StyleSheet.create({
  box: { flex: 1 },
  scroll: { padding: SPACING.sm, gap: SPACING.sm },
  headRight: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  headRightText: {
    fontFamily: mono,
    fontSize: FONTS.sizes.xs - 2,
    color: COLORS.greenDim,
    letterSpacing: 1,
  },
  headline: { fontFamily: mono, fontSize: FONTS.sizes.xs, color: COLORS.cyan, letterSpacing: 0.5 },

  card: {
    borderWidth: 1,
    borderColor: COLORS.borderDim,
    backgroundColor: 'rgba(0,255,65,0.03)',
    padding: SPACING.sm,
    marginBottom: SPACING.sm,
    gap: 6,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  whoTag: {
    fontFamily: mono,
    fontSize: FONTS.sizes.xs - 1,
    fontWeight: '700',
    paddingHorizontal: 5,
    letterSpacing: 1,
  },
  whoTagMe: { color: COLORS.background, backgroundColor: COLORS.green },
  whoTagPartner: { color: COLORS.background, backgroundColor: COLORS.cyan },
  dot: { width: 7, height: 7, borderRadius: 4 },
  statusText: {
    fontFamily: mono,
    fontSize: FONTS.sizes.xs - 2,
    letterSpacing: 1,
    fontWeight: '700',
  },
  weekTotal: { fontFamily: mono, fontSize: FONTS.sizes.xs - 2, color: COLORS.greenDim },

  nowBox: {
    borderLeftWidth: 0,
    paddingLeft: SPACING.sm,
    paddingVertical: 2,
    gap: 2,
  },
  nowAccent: { position: 'absolute', left: 0, top: 2, bottom: 2, width: 2 },
  nowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  svcCode: { fontFamily: mono, fontSize: FONTS.sizes.xs - 1, fontWeight: '700', letterSpacing: 1 },
  elapsed: { fontFamily: mono, fontSize: FONTS.sizes.xs - 1, color: COLORS.greenDim },
  nowTitle: { fontFamily: mono, fontSize: FONTS.sizes.sm, color: COLORS.white },
  nowArtist: { fontFamily: mono, fontSize: FONTS.sizes.xs, color: COLORS.greenDim },
  nowNote: {
    fontFamily: mono,
    fontSize: FONTS.sizes.xs - 1,
    color: COLORS.green,
    lineHeight: 17,
    marginTop: 2,
  },
  nothing: { fontFamily: mono, fontSize: FONTS.sizes.xs, color: COLORS.greenDim, opacity: 0.8 },

  titleBlock: { borderTopWidth: 1, borderTopColor: COLORS.borderDim, paddingTop: 6, gap: 3 },
  title: {
    fontFamily: mono,
    fontSize: FONTS.sizes.md,
    fontWeight: '700',
    color: COLORS.greenBright,
    textShadowColor: COLORS.green,
    textShadowRadius: 8,
    textShadowOffset: { width: 0, height: 0 },
  },
  analyzingText: {
    fontFamily: mono,
    fontSize: FONTS.sizes.sm,
    color: COLORS.amber,
    letterSpacing: 1,
  },
  tagline: { fontFamily: mono, fontSize: FONTS.sizes.xs - 1, color: COLORS.white, opacity: 0.85 },
  traits: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  trait: {
    fontFamily: mono,
    fontSize: FONTS.sizes.xs - 2,
    color: COLORS.green,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 4,
  },

  shareRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  shareLabel: { width: 48, fontFamily: mono, fontSize: FONTS.sizes.xs - 3, color: COLORS.greenDim },
  barTrack: { flex: 1, height: 4, backgroundColor: COLORS.greenFaint },
  barFill: { height: 4 },
  sharePct: {
    width: 34,
    textAlign: 'right',
    fontFamily: mono,
    fontSize: FONTS.sizes.xs - 3,
    color: COLORS.greenDim,
  },

  sweep: {
    height: 2,
    backgroundColor: COLORS.greenBright,
    shadowColor: COLORS.green,
    shadowOpacity: 1,
    shadowRadius: 8,
    elevation: 4,
  },

  together: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderStyle: 'dashed',
    padding: SPACING.sm,
    gap: 3,
  },
  togetherLive: {
    borderColor: COLORS.cyan,
    borderStyle: 'solid',
    backgroundColor: 'rgba(0, 255, 255, 0.04)',
  },
  togetherHead: { flexDirection: 'row', alignItems: 'center' },
  togetherState: {
    fontFamily: mono,
    fontSize: FONTS.sizes.xs - 3,
    color: COLORS.cyan,
    letterSpacing: 1,
  },
  togetherWait: { fontFamily: mono, fontSize: FONTS.sizes.xs, color: COLORS.greenDim },
  togetherTag: {
    fontFamily: mono,
    fontSize: FONTS.sizes.xs - 2,
    color: COLORS.cyan,
    letterSpacing: 1,
  },
  togetherText: { fontFamily: mono, fontSize: FONTS.sizes.xs, color: COLORS.white, lineHeight: 18 },

  footer: { flexDirection: 'row', alignItems: 'center' },
  footerText: {
    fontFamily: mono,
    fontSize: FONTS.sizes.xs - 2,
    color: COLORS.greenDim,
    letterSpacing: 1,
  },
  footerBusy: {
    fontFamily: mono,
    fontSize: FONTS.sizes.xs - 2,
    color: COLORS.amber,
    letterSpacing: 1,
  },
  rescan: { fontFamily: mono, fontSize: FONTS.sizes.xs - 1, color: COLORS.green },
  error: { fontFamily: mono, fontSize: FONTS.sizes.xs - 2, color: COLORS.red },
});

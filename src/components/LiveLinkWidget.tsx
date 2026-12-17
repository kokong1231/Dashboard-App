import React, { memo, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
  FadeInUp,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import GlowBox from './GlowBox';
import EqualizerBars from './EqualizerBars';
import { COLORS, FONTS, RADIUS, SPACING } from '@/theme';
import { getMediaService } from '@/constants/mediaServices';
import { MediaLogEntry, NowPlaying, useMediaStore } from '@/store/useMediaStore';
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
import { useCrossLinkStore } from '@/store/useCrossLinkStore';

// ── Pieces ────────────────────────────────────────────────────────────────────

function useTicker(ms: number) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setT(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return t;
}

/** 이니셜 아바타 — 재생 중이면 바깥으로 퍼지는 링 */
function Avatar({ label, color, live }: { label: string; color: string; live: boolean }) {
  const r = useSharedValue(0);
  useEffect(() => {
    r.value = live
      ? withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false)
      : withTiming(0);
  }, [live, r]);
  const ring = useAnimatedStyle(() => ({
    opacity: live ? 0.6 * (1 - r.value) : 0,
    transform: [{ scale: 1 + r.value * 0.6 }],
  }));
  return (
    <View style={styles.avatarWrap}>
      <Animated.View style={[styles.avatarRing, { borderColor: color }, ring]} />
      <View style={[styles.avatar, { backgroundColor: color }]}>
        <Text style={styles.avatarText}>{label}</Text>
      </View>
    </View>
  );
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

// ── Person card ───────────────────────────────────────────────────────────────

type Status = 'onair' | 'paused' | 'idle' | 'away' | 'offline';

const STATUS_META: Record<Status, { label: string; color: string }> = {
  onair: { label: '재생 중', color: COLORS.success },
  paused: { label: '일시정지', color: COLORS.warning },
  idle: { label: '대기 중', color: COLORS.textHint },
  away: { label: '자리 비움', color: COLORS.warning },
  offline: { label: '연결 끊김', color: COLORS.error },
};

interface CardProps {
  who: string;
  isMe: boolean;
  now: NowPlaying | null;
  log: MediaLogEntry[];
  status: Status;
  insight?: PersonInsight;
  /** 재생 미디어가 바뀌어 새 분석을 기다리는 중 */
  pending: boolean;
  tick: number;
  index: number;
}

function AnalyzingRow() {
  return (
    <Animated.View entering={FadeIn.duration(300)} style={styles.analyzingRow}>
      <ActivityIndicator size="small" color={COLORS.primaryLighter} />
      <Text style={styles.analyzingText}>분석 중..</Text>
    </Animated.View>
  );
}

function PersonCard({ who, isMe, now, log, status, insight, pending, tick, index }: CardProps) {
  const stats = useMemo(() => computeStats(log), [log]);
  const svc = getMediaService(now?.serviceId);
  const meta = STATUS_META[status];
  const showNow = now && svc && (status === 'onair' || status === 'paused');
  const accent = isMe ? COLORS.primary : COLORS.info;

  return (
    <Animated.View entering={FadeInUp.duration(400).delay(100 * index)} style={styles.card}>
      <View style={styles.cardHead}>
        <Avatar label={(NAMES[who] ?? who).slice(0, 3)} color={accent} live={status === 'onair'} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{isMe ? `${NAMES[who]} (나)` : NAMES[who]}</Text>
          <View style={styles.statusRow}>
            <View style={[styles.statusDot, { backgroundColor: meta.color }]} />
            <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
          </View>
        </View>
        <Text style={styles.weekTotal}>
          {stats.totalSeconds >= 60
            ? `최근 7일 동안 ${formatDuration(stats.totalSeconds)} 감상`
            : '최근 7일 감상 기록 없음'}
        </Text>
      </View>

      {showNow ? (
        <View style={styles.nowBox}>
          <View style={styles.nowRow}>
            <View style={[styles.svcChip, { backgroundColor: svc!.color }]}>
              <Text style={styles.svcChipText}>{svc!.name}</Text>
            </View>
            <EqualizerBars active={status === 'onair'} height={11} />
            <View style={{ flex: 1 }} />
            {status === 'onair' && (
              <Text style={styles.elapsed}>{formatElapsed(now!.since, tick)}</Text>
            )}
          </View>
          <Animated.Text
            key={now!.title}
            entering={FadeIn.duration(500)}
            style={styles.nowTitle}
            numberOfLines={2}
          >
            {now!.title || '제목 미상'}
          </Animated.Text>
          {!!now!.artist && (
            <Text style={styles.nowArtist} numberOfLines={1}>
              {now!.artist}
            </Text>
          )}
          {pending ? (
            <AnalyzingRow />
          ) : (
            !!insight?.nowNote && (
              <Animated.Text
                key={insight.nowNote}
                entering={FadeIn.duration(600)}
                style={styles.nowNote}
              >
                {insight.nowNote}
              </Animated.Text>
            )
          )}
        </View>
      ) : (
        <Text style={styles.nothing}>
          {status === 'offline'
            ? '상대 기기와 연결되지 않았어요'
            : '지금 재생 중인 콘텐츠가 없어요'}
        </Text>
      )}

      {pending ? (
        <View style={styles.titleBlock}>
          <AnalyzingRow />
        </View>
      ) : insight ? (
        <View style={styles.titleBlock}>
          <Animated.View
            key={insight.title}
            entering={FadeIn.duration(400)}
            style={styles.titleBadge}
          >
            <Text style={styles.titleSpark}>✦</Text>
            <Text style={styles.title}>{insight.title}</Text>
          </Animated.View>
          <Text style={styles.tagline}>{insight.tagline}</Text>
          <View style={styles.traits}>
            {insight.traits.slice(0, 3).map(t => (
              <View key={t} style={styles.trait}>
                <Text style={styles.traitText}>{`#${t}`}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {stats.services.slice(0, 3).map(s => {
        const sv = getMediaService(s.serviceId);
        return (
          <View key={s.serviceId} style={styles.shareRow}>
            <Text style={styles.shareLabel} numberOfLines={1}>
              {sv?.name ?? s.serviceId}
            </Text>
            <ShareBar share={s.share} color={accent} />
            <Text style={styles.sharePct}>{`${Math.round(s.share * 100)}%`}</Text>
          </View>
        );
      })}
    </Animated.View>
  );
}

// ── 둘의 취향 궁합 ────────────────────────────────────────────────────────────

/** 깜빡이는 글쓰기 커서 */
function Caret() {
  const o = useSharedValue(1);
  useEffect(() => {
    o.value = withRepeat(withTiming(0, { duration: 450 }), -1, true);
  }, [o]);
  const st = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.Text style={[styles.caret, st]}>▍</Animated.Text>;
}

/**
 * 새로 써질 땐 몽글이와 찾아온 ohs 의 펫이 이야기를 나누는 동안 한 글자씩 작성된다.
 */
function Together({ text, stamp }: { text: string; stamp: string }) {
  const phase = useCrossLinkStore(s => s.phase);
  const shown = useCrossLinkStore(s => s.shown);
  const crossText = useCrossLinkStore(s => s.text);
  const live = phase !== 'idle' && crossText === text;
  const waiting = live && (phase === 'summon' || phase === 'arrive');
  const writing = live && phase === 'talk';

  return (
    <Animated.View
      key={stamp}
      entering={FadeInUp.duration(500)}
      style={[styles.together, live && styles.togetherLive]}
    >
      <View style={styles.togetherHead}>
        <Text style={styles.togetherTag}>둘의 취향 궁합</Text>
        <View style={{ flex: 1 }} />
        {waiting ? (
          <View style={styles.togetherState}>
            <ActivityIndicator size="small" color={COLORS.primaryLighter} />
            <Text style={styles.togetherStateText}>ohs의 펫을 기다리는 중</Text>
          </View>
        ) : writing ? (
          <View style={styles.togetherState}>
            <Text style={styles.togetherStateText}>몽글이 ♡ ohs의 펫이 쓰는 중</Text>
          </View>
        ) : null}
      </View>
      {waiting ? (
        <Text style={styles.togetherWait}>새 궁합 이야기가 곧 도착해요…</Text>
      ) : writing ? (
        <Text style={styles.togetherText}>
          {text.slice(0, shown)}
          <Caret />
        </Text>
      ) : (
        <Text style={styles.togetherText}>{text}</Text>
      )}
    </Animated.View>
  );
}

// ── Widget ────────────────────────────────────────────────────────────────────

function statusOf(
  now: NowPlaying | null,
  presence: 'live' | 'wait' | 'unknown',
  stale: boolean,
): Status {
  if (stale) return 'offline';
  if (now?.playing) return 'onair';
  if (now?.title) return 'paused';
  return presence === 'wait' ? 'away' : 'idle';
}

function agoLabel(iso: string | undefined, t: number) {
  if (!iso) return '아직 분석 전';
  const m = Math.floor((t - new Date(iso).getTime()) / 60000);
  return m < 1 ? '방금 분석' : `${m}분 전 분석`;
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

  return (
    <GlowBox
      title="라이브 링크"
      titleRight={connected ? `${LIVE_SYNC_MS / 1000}초마다 동기화` : '오프라인'}
      style={styles.box}
      noPadding
    >
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* 둘의 취향 궁합은 제일 위 */}
        {insight?.together ? (
          <Together text={insight.together} stamp={insight.generatedAt} />
        ) : null}

        {insight?.headline ? (
          <Animated.Text
            key={insight.headline}
            entering={FadeIn.duration(600)}
            style={styles.headline}
          >
            {insight.headline}
          </Animated.Text>
        ) : null}

        {/* jin 앱에선 내(jin) 카드가 위 */}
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

        <View style={styles.footer}>
          {analyzing ? (
            <View style={styles.busy}>
              <ActivityIndicator size="small" color={COLORS.primaryLighter} />
              <Text style={styles.footerText}>Claude가 분석하는 중…</Text>
            </View>
          ) : (
            <Text style={styles.footerText}>
              {`${agoLabel(insight?.generatedAt, tick)}${
                nextMin != null ? ` · ${nextMin}분 후 다시` : ''
              }`}
            </Text>
          )}
          <View style={{ flex: 1 }} />
          <TouchableOpacity
            onPress={() => analyze(true)}
            disabled={analyzing}
            style={[styles.rescan, analyzing && { opacity: 0.4 }]}
            activeOpacity={0.8}
          >
            <Text style={styles.rescanText}>다시 분석</Text>
          </TouchableOpacity>
        </View>
        {!!error && <Text style={styles.error}>{error}</Text>}
      </ScrollView>
    </GlowBox>
  );
}

export default memo(LiveLinkWidget);

// ── Styles ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  box: { flex: 1 },
  scroll: { padding: SPACING.md, gap: SPACING.md },
  headline: {
    fontFamily: FONTS.sansMedium,
    fontSize: FONTS.sizes.sm,
    fontWeight: '700',
    color: COLORS.primaryLighter,
  },

  card: {
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  avatarWrap: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  avatarRing: {
    position: 'absolute',
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.white,
  },
  name: {
    fontFamily: FONTS.sansMedium,
    fontSize: FONTS.sizes.sm,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontFamily: FONTS.sans, fontSize: 11, fontWeight: '600' },
  weekTotal: { fontFamily: FONTS.sans, fontSize: 11, color: COLORS.textHint },

  nowBox: {
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    padding: SPACING.sm,
    gap: 4,
  },
  nowRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  svcChip: { borderRadius: RADIUS.sm, paddingHorizontal: 6, paddingVertical: 1 },
  svcChipText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.white,
  },
  elapsed: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.primaryLighter },
  nowTitle: {
    fontFamily: FONTS.sansMedium,
    fontSize: FONTS.sizes.sm,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  nowArtist: { fontFamily: FONTS.sans, fontSize: FONTS.sizes.xs - 1, color: COLORS.textSecondary },
  nowNote: {
    fontFamily: FONTS.sans,
    fontSize: FONTS.sizes.xs - 1,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  nothing: { fontFamily: FONTS.sans, fontSize: FONTS.sizes.xs - 1, color: COLORS.textHint },

  titleBlock: { gap: 5 },
  analyzingRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  analyzingText: {
    fontFamily: FONTS.sans,
    fontSize: FONTS.sizes.xs - 1,
    color: COLORS.textSecondary,
  },
  titleBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 5,
    backgroundColor: COLORS.primarySurface,
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
    shadowColor: COLORS.primaryLight,
    shadowOpacity: 0.6,
    shadowRadius: 10,
    elevation: 5,
  },
  titleSpark: { fontSize: FONTS.sizes.xs, color: COLORS.primaryLighter },
  title: {
    fontFamily: FONTS.sansMedium,
    fontSize: FONTS.sizes.sm,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  tagline: { fontFamily: FONTS.sans, fontSize: FONTS.sizes.xs - 1, color: COLORS.textSecondary },
  traits: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  trait: {
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    backgroundColor: COLORS.accentDim,
  },
  traitText: { fontFamily: FONTS.sans, fontSize: 11, color: COLORS.accent },

  shareRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  shareLabel: { width: 76, fontFamily: FONTS.sans, fontSize: 11, color: COLORS.textHint },
  barTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.divider,
    overflow: 'hidden',
  },
  barFill: { height: 6, borderRadius: 3 },
  sharePct: {
    width: 34,
    textAlign: 'right',
    fontFamily: FONTS.sans,
    fontSize: 11,
    color: COLORS.textHint,
  },

  together: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 4,
    backgroundColor: COLORS.primarySurface,
    borderWidth: 1,
    borderColor: COLORS.primaryDark,
  },
  togetherLive: {
    borderColor: COLORS.primaryLighter,
    shadowColor: COLORS.primaryLight,
    shadowOpacity: 0.6,
    shadowRadius: 10,
    elevation: 5,
  },
  togetherHead: { flexDirection: 'row', alignItems: 'center' },
  togetherState: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  togetherStateText: { fontFamily: FONTS.sans, fontSize: 10, color: COLORS.primaryLighter },
  togetherWait: { fontFamily: FONTS.sans, fontSize: FONTS.sizes.xs, color: COLORS.textHint },
  caret: { color: COLORS.primaryLighter, fontSize: FONTS.sizes.xs },
  togetherTag: {
    fontFamily: FONTS.sansMedium,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryLighter,
  },
  togetherText: {
    fontFamily: FONTS.sans,
    fontSize: FONTS.sizes.xs,
    color: COLORS.textPrimary,
    lineHeight: 19,
  },

  footer: { flexDirection: 'row', alignItems: 'center' },
  busy: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  footerText: { fontFamily: FONTS.sans, fontSize: 11, color: COLORS.textHint },
  rescan: {
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 5,
    backgroundColor: COLORS.primary,
  },
  rescanText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textOnPrimary,
  },
  error: { fontFamily: FONTS.sans, fontSize: 11, color: COLORS.error },
});

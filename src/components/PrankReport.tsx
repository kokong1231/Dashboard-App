import React, { memo, useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  SharedValue,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, FONTS } from '@/theme';
import { PARTNER_WHO } from '@/store/useLinkStore';
import { usePrankStore } from '@/store/usePrankStore';
import { DASH_SECTIONS, NAMES, PrankPlan, SectionInfo, Who } from '@/prank/prankTypes';
import { PrankOverlay, usePrankTransform } from './PrankFx';

// ── 장난 보고 카드 (장난친 쪽) ───────────────────────────────────────────────
// 내 펫이 돌아오면 상대 대시보드 미니맵 위에서 어떤 섹션에 무슨 장난을 쳤는지
// 데모 애니메이션으로 되풀이해 보여 준다.

const PARTNER = PARTNER_WHO as Who;
const MAP_W = 300;
const MAP_H = 172;
const THEME = {
  font: FONTS.sans,
  bg: 'rgba(22, 14, 40, 0.96)',
  line: COLORS.primaryLighter,
  dim: COLORS.textHint,
  accent: '#9FD3FF',
  hot: '#FF8FB3',
  text: COLORS.textPrimary,
  box: 'rgba(199, 125, 255, 0.06)',
  boxLine: 'rgba(199, 125, 255, 0.3)',
  pet: '#C9A7FF',
};

const SOURCE_LABEL: Record<PrankPlan['source'], string> = {
  claude: 'Claude 가 새로 지음',
  library: '보관함에서 꺼냄',
  local: '오프라인 장난',
};

/** 데모 한 바퀴: 펫 도착 → 장난(0→1) → 잠깐 감상 → 수습(1→0) → 쉼 */
const LOOP = { arrive: 700, prank: 1300, hold: 1600, fix: 1200, rest: 700 };

function FakeContent({ w, h }: { w: number; h: number }) {
  const rows = Math.max(2, Math.floor((h - 12) / 9));
  return (
    <View style={styles.fake}>
      <View style={[styles.fakeHead, { width: w * 0.5 }]} />
      {Array.from({ length: rows }, (_, i) => (
        <View
          key={i}
          style={[styles.fakeRow, { width: (w - 10) * (0.45 + ((i * 37) % 50) / 100) }]}
        />
      ))}
    </View>
  );
}

function TargetBox({
  s,
  plan,
  amt,
}: {
  s: SectionInfo;
  plan: PrankPlan;
  amt: SharedValue<number>;
}) {
  const w = s.rect.w * MAP_W;
  const h = s.rect.h * MAP_H;
  const transform = usePrankTransform(plan.effects, amt);
  const ring = useAnimatedStyle(() => ({ opacity: 0.5 + amt.value * 0.5 }));
  return (
    <View
      style={[
        styles.box,
        styles.clip,
        { left: s.rect.x * MAP_W, top: s.rect.y * MAP_H, width: w - 2, height: h - 2 },
      ]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, transform]}>
        <FakeContent w={w} h={h} />
        <Text numberOfLines={1} style={styles.boxLabel}>
          {s.name}
        </Text>
      </Animated.View>
      <PrankOverlay effects={plan.effects} amt={amt} w={w - 2} h={h - 2} seed={s.id} />
      <Animated.View style={[StyleSheet.absoluteFill, styles.hotRing, ring]} pointerEvents="none" />
    </View>
  );
}

/** 미니맵 위를 날아가는 내 펫 점 */
function PetDot({ to, t }: { to: SectionInfo; t: SharedValue<number> }) {
  const tx = (to.rect.x + to.rect.w * 0.6) * MAP_W;
  const ty = (to.rect.y + to.rect.h) * MAP_H - 12;
  const style = useAnimatedStyle(() => {
    const v = t.value; // 0 = 화면 밖 오른쪽, 1 = 섹션 도착, 2 = 다시 밖으로
    const go = Math.min(1, v);
    const back = Math.max(0, v - 1);
    const x = MAP_W + 10 + (tx - MAP_W - 10) * go + (MAP_W + 10 - tx) * back;
    const y = ty - Math.sin(Math.PI * (v <= 1 ? go : back)) * 26;
    return {
      opacity: v > 0.02 && v < 1.98 ? 1 : 0,
      transform: [{ translateX: x }, { translateY: y }],
    };
  });
  return <Animated.View style={[styles.petDot, style]} />;
}

function MiniMap({ plan }: { plan: PrankPlan }) {
  const sections = DASH_SECTIONS[plan.to];
  const target = sections.find(s => s.id === plan.section) ?? sections[0];
  const amt = useSharedValue(0);
  const pet = useSharedValue(0);

  useEffect(() => {
    const total = LOOP.arrive + LOOP.prank + LOOP.hold + LOOP.fix + LOOP.rest;
    pet.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: LOOP.arrive, easing: Easing.out(Easing.quad) }),
          withDelay(LOOP.prank, withTiming(2, { duration: 600, easing: Easing.in(Easing.quad) })),
          withTiming(2, { duration: total - LOOP.arrive - LOOP.prank - 600 }),
          withTiming(0, { duration: 0 }),
        ),
        -1,
        false,
      ),
    );
    amt.set(
      withRepeat(
        withSequence(
          withDelay(
            LOOP.arrive,
            withTiming(1, { duration: LOOP.prank, easing: Easing.out(Easing.back(1.3)) }),
          ),
          withDelay(
            LOOP.hold,
            withTiming(0, { duration: LOOP.fix, easing: Easing.inOut(Easing.quad) }),
          ),
          withTiming(0, { duration: LOOP.rest }),
        ),
        -1,
        false,
      ),
    );
    return () => {
      cancelAnimation(amt);
      cancelAnimation(pet);
    };
  }, [amt, pet]);

  return (
    <View style={styles.map}>
      {sections
        .filter(s => s.id !== target.id)
        .map(s => (
          <View
            key={s.id}
            style={[
              styles.box,
              {
                left: s.rect.x * MAP_W,
                top: s.rect.y * MAP_H,
                width: s.rect.w * MAP_W - 2,
                height: s.rect.h * MAP_H - 2,
              },
            ]}
          >
            <Text numberOfLines={1} style={[styles.boxLabel, styles.boxLabelDim]}>
              {s.name}
            </Text>
          </View>
        ))}
      <View style={[styles.header, { height: MAP_H * 0.07 }]} />
      <TargetBox s={target} plan={plan} amt={amt} />
      <PetDot to={target} t={pet} />
    </View>
  );
}

function PrankReport({ hidden = false }: { hidden?: boolean }) {
  const phase = usePrankStore(s => s.out.phase);
  const plan = usePrankStore(s => s.out.plan);
  const fixed = usePrankStore(s => s.out.fixed);
  const key = usePrankStore(s => s.out.key);
  const close = usePrankStore(s => s.closeReport);

  if (hidden) return null;

  if (phase === 'away' && plan) {
    return (
      <Animated.View
        key={`away-${key}`}
        entering={FadeIn.duration(250)}
        exiting={FadeOut.duration(250)}
        style={styles.chip}
        pointerEvents="none"
      >
        <Text style={styles.chipText}>{`♪ ${NAMES[plan.to]} 대시보드에 장난치러 가는 중…`}</Text>
      </Animated.View>
    );
  }
  if (phase !== 'report' || !plan) return null;

  const partner = NAMES[PARTNER];
  return (
    <Animated.View
      key={`rep-${key}`}
      entering={FadeIn.duration(300)}
      exiting={FadeOut.duration(300)}
      style={styles.wrap}
      pointerEvents="box-none"
    >
      <Pressable onPress={close} style={styles.card}>
        <View style={styles.head}>
          <Text style={styles.tag}>{'♡ 장난 보고서'}</Text>
          <View style={{ flex: 1 }} />
          <Text style={styles.src}>{SOURCE_LABEL[plan.source]}</Text>
          <Text style={styles.x}>{'  ✕'}</Text>
        </View>
        <Text numberOfLines={1} style={styles.title}>{`『${plan.title}』`}</Text>
        <MiniMap plan={plan} />
        <Text style={styles.report}>{plan.report}</Text>
        <Text style={[styles.status, fixed && styles.statusDone]}>
          {fixed
            ? `✓ ${partner}의 펫이 열심히 수습했어요`
            : `… ${partner}의 펫이 ${plan.fixAction}`}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

export default memo(PrankReport);

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 28,
  },
  card: {
    width: MAP_W + 24,
    padding: 12,
    gap: 6,
    borderWidth: 1,
    borderColor: THEME.line,
    borderRadius: 16,
    backgroundColor: THEME.bg,
    shadowColor: THEME.line,
    shadowOpacity: 0.6,
    shadowRadius: 14,
    elevation: 12,
  },
  head: { flexDirection: 'row', alignItems: 'center' },
  tag: {
    fontFamily: THEME.font,
    fontSize: 11,
    fontWeight: '800',
    color: THEME.hot,
    letterSpacing: 1,
  },
  src: { fontFamily: THEME.font, fontSize: 9, color: THEME.dim, letterSpacing: 1 },
  x: { fontFamily: THEME.font, fontSize: 11, color: THEME.dim },
  title: {
    fontFamily: THEME.font,
    fontSize: 15,
    fontWeight: '800',
    color: THEME.line,
    textShadowColor: THEME.line,
    textShadowRadius: 4,
    textShadowOffset: { width: 0, height: 0 },
  },
  map: {
    width: MAP_W,
    height: MAP_H,
    borderWidth: 1,
    borderColor: THEME.boxLine,
    borderRadius: 8,
    backgroundColor: 'rgba(8, 11, 20, 0.7)',
    overflow: 'hidden',
  },
  header: {
    position: 'absolute',
    left: 2,
    right: 2,
    top: 2,
    backgroundColor: 'rgba(199,125,255,0.1)',
  },
  box: {
    position: 'absolute',
    margin: 1,
    borderWidth: 1,
    borderColor: THEME.boxLine,
    backgroundColor: THEME.box,
  },
  clip: { overflow: 'hidden', backgroundColor: 'rgba(30, 20, 56, 0.95)' },
  hotRing: { borderWidth: 2, borderColor: THEME.hot },
  boxLabel: {
    position: 'absolute',
    left: 4,
    bottom: 2,
    fontFamily: THEME.font,
    fontSize: 8,
    fontWeight: '700',
    color: THEME.text,
  },
  boxLabelDim: { color: THEME.dim },
  fake: { padding: 5, gap: 4 },
  fakeHead: { height: 4, backgroundColor: THEME.accent, opacity: 0.6 },
  fakeRow: { height: 3, backgroundColor: THEME.line, opacity: 0.35 },
  petDot: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: THEME.pet,
    shadowColor: THEME.pet,
    shadowOpacity: 1,
    shadowRadius: 6,
    elevation: 4,
  },
  report: { fontFamily: THEME.font, fontSize: 11, color: THEME.text, lineHeight: 16 },
  status: { fontFamily: THEME.font, fontSize: 11, color: COLORS.warning },
  statusDone: { color: THEME.line },
  chip: {
    position: 'absolute',
    right: 16,
    bottom: 24,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: THEME.hot,
    borderRadius: 12,
    backgroundColor: THEME.bg,
  },
  chipText: { fontFamily: THEME.font, fontSize: 11, color: THEME.hot, letterSpacing: 0.5 },
});

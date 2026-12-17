import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useBatteryLevel, usePowerState } from 'react-native-device-info';
import { useClock } from '@/hooks/useClock';
import { useDecodeText } from '@/hooks/useDecodeText';
import { useMediaStore } from '@/store/useMediaStore';
import BlinkCursor from './BlinkCursor';
import { COLORS, FONTS, SPACING } from '@/theme';

function BatteryIndicator() {
  const level = useBatteryLevel(); // 0.0 – 1.0, or -1 if unknown
  const powerState = usePowerState();

  if (level == null || level < 0) return null;

  const pct = Math.round((level as number) * 100);
  const isCharging = powerState.batteryState === 'charging' || powerState.batteryState === 'full';

  // 4-block bar
  const filled = Math.round((pct / 100) * 4);
  const bar = '█'.repeat(filled) + '░'.repeat(4 - filled);

  const color =
    pct >= 60 ? COLORS.green :
    pct >= 25 ? COLORS.amber :
    COLORS.red;

  return (
    <View style={styles.battery}>
      <Text style={[styles.batteryBar, { color }]}>{bar}</Text>
      <Text style={[styles.batteryPct, { color }]}>
        {isCharging ? '⚡' : ''}{pct}%
      </Text>
    </View>
  );
}

// 초 단위 리렌더를 시계 텍스트에만 한정
function Clock() {
  const { timeString, dateString, dayString } = useClock();
  return (
    <>
      <Text style={styles.datetime}>{dayString} {dateString}</Text>
      <Text style={styles.timeSep}>  </Text>
      <Text style={styles.time}>{timeString}</Text>
    </>
  );
}

// 12시 방향 음소거 상태 — 탭하면 전환 (다섯 손가락 터치와 동일)
function MuteStatus() {
  const muted = useMediaStore(st => st.muted);
  const toggle = useMediaStore(st => st.toggleMute);
  return (
    <View style={styles.center} pointerEvents="box-none">
      <Pressable onPress={toggle} hitSlop={8} style={[styles.muteBox, muted && styles.muteBoxOn]}>
        <Text style={[styles.muteText, muted && styles.muteTextOn]}>
          {muted ? 'AUDIO::MUTED' : 'AUDIO::ON'}
        </Text>
      </Pressable>
    </View>
  );
}

function HeaderBar() {
  const title = useDecodeText('OHS_DASHBOARD', 1100, 500);

  return (
    <View style={styles.container}>
      {/* Left: title */}
      <View style={styles.section}>
        <Text style={styles.prefix}>&gt;&gt; </Text>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.version}> v1.0</Text>
      </View>

      <MuteStatus />

      {/* Right: datetime + battery */}
      <View style={styles.sectionRight}>
        <BatteryIndicator />
        <View style={styles.separator} />
        <Clock />
        <BlinkCursor char="_" size={FONTS.sizes.sm} />
      </View>
    </View>
  );
}

export default React.memo(HeaderBar);

const styles = StyleSheet.create({
  container: {
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  section: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  muteBox: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: COLORS.greenFaint,
  },
  muteBoxOn: {
    borderColor: COLORS.amber,
    backgroundColor: 'rgba(255, 176, 0, 0.12)',
  },
  muteText: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs,
    color: COLORS.greenDim,
    letterSpacing: 2,
  },
  muteTextOn: { color: COLORS.amber, fontWeight: '700' },
  sectionRight: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  prefix: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.sm,
    color: COLORS.greenDim,
  },
  title: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.md,
    color: COLORS.greenBright,
    fontWeight: '700',
    letterSpacing: 3,
    textShadowColor: 'rgba(0, 255, 65, 0.7)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  version: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs,
    color: COLORS.greenDim,
    letterSpacing: 1,
  },
  datetime: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.sm,
    color: COLORS.greenDim,
    letterSpacing: 1,
  },
  timeSep: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.sm,
    color: COLORS.greenDim,
  },
  time: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.sm,
    color: COLORS.glyph,
    letterSpacing: 2,
    textShadowColor: 'rgba(0, 255, 65, 0.7)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  battery: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  batteryBar: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs,
    letterSpacing: -1,
  },
  batteryPct: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs,
    letterSpacing: 0.5,
  },
  separator: {
    width: 1,
    height: 14,
    backgroundColor: COLORS.greenFaint,
    marginHorizontal: SPACING.sm,
  },
});

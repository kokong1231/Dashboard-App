import React, { useEffect, useRef } from 'react';
import { GestureResponderEvent, Platform, StatusBar, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInUp, SlideInLeft, SlideInRight } from 'react-native-reanimated';
import { useWeatherStore } from '@/store/useWeatherStore';
import { useClaudeStore } from '@/store/useClaudeStore';
import HeaderBar from '@/components/HeaderBar';
import WeatherWidget from '@/components/WeatherWidget';
import CalendarWidget from '@/components/CalendarWidget';
import ShortcutWidget from '@/components/ShortcutWidget';
// import CanvasWidget from '@/components/CanvasWidget'; // 캔버스 임시 비활성화 (사용 빈도 낮음)
import LiveVillageSection from '@/components/LiveVillageSection';
import { useVillageStore } from '@/village/useVillageStore';
import MediaDeckWidget from '@/components/MediaDeckWidget';
import EqualizerBars from '@/components/EqualizerBars';
import SwipeTabs, { SwipeTab } from '@/components/SwipeTabs';
import SectionFx from '@/components/SectionFx';
import RoamingCritter from '@/components/RoamingCritter';
import CrossLinkGuest from '@/components/CrossLinkGuest';
import CrossLinkToast from '@/components/CrossLinkToast';
import PrankVisitor from '@/components/PrankVisitor';
import ChatVisitor from '@/components/ChatVisitor';
import PrankReport from '@/components/PrankReport';
import { useMediaStore } from '@/store/useMediaStore';
import { useLinkStore } from '@/store/useLinkStore';
import MuteToast from '@/components/MuteToast';
import ClaudeMonitorWidget from '@/components/ClaudeMonitorWidget';
import { COLORS, SPACING } from '@/theme';
import { useInterval } from '@/hooks/useInterval';

// 탭 라벨 옆 재생 표시 — 날씨 탭을 보고 있어도 미디어 재생 여부를 알 수 있다
function MediaTabBadge() {
  const playing = useMediaStore(s => !!s.now?.playing);
  return playing ? <EqualizerBars active height={10} bars={3} color={COLORS.success} /> : null;
}

// 좌측 상단: 날씨 ↔ 미디어 (탭 전환 + 좌우 스와이프)
const LEFT_TOP_TABS: SwipeTab[] = [
  { key: 'weather', label: '날씨', render: () => <WeatherWidget /> },
  {
    key: 'media',
    label: '미디어',
    render: () => <MediaDeckWidget />,
    lazy: true,
    capturesHorizontalGestures: true,
    Badge: MediaTabBadge,
  },
];

export default function DashboardScreen() {
  const fetchWeather = useWeatherStore(s => s.fetch);
  const fetchClaude = useClaudeStore(s => s.fetch);
  const hydrateMedia = useMediaStore(s => s.hydrate);
  const initLink = useLinkStore(s => s.init);
  // 미디어를 펼치면 좌측 컬럼만 남긴다 (WebView 는 다시 마운트되지 않아 재생이 이어진다)
  const expanded = useMediaStore(s => s.expanded);
  // 마을 전체 화면은 같은 방식으로 라이브 링크 칸만 남긴다
  const villageFull = useVillageStore(s => s.full);

  // 화면을 세 손가락으로 터치하면 미디어 음소거 전환 (한 번의 터치 동작에 한 번만)
  const toggleMute = useMediaStore(s => s.toggleMute);
  const multiFired = useRef(false);
  const onTouchStart = (e: GestureResponderEvent) => {
    // Android 에서 touches 에 이미 뗀 손가락이 남는 경우가 있어, 최근 0.8초 안에 닿은 것만 센다
    const { touches, timestamp } = e.nativeEvent;
    const live = touches.filter(t => Math.abs(timestamp - t.timestamp) < 800).length;
    if (!multiFired.current && live >= 3) {
      multiFired.current = true;
      toggleMute();
    }
  };
  const onTouchEnd = (e: GestureResponderEvent) => {
    if (e.nativeEvent.touches.length === 0) multiFired.current = false;
  };

  useEffect(() => {
    fetchWeather();
    fetchClaude();
    hydrateMedia().finally(initLink);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useInterval(() => {
    fetchWeather();
  }, 30000);

  return (
    <View
      style={styles.root}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      <StatusBar translucent backgroundColor="transparent" barStyle="light-content" />

      <Animated.View entering={FadeIn.duration(600)} style={styles.content}>
        <View style={villageFull && styles.hidden}>
          <HeaderBar />
        </View>

        <View style={styles.columns}>
          {/* Left: Weather + Calendar */}
          <Animated.View
            entering={SlideInLeft.duration(500).delay(150)}
            style={[styles.colLeft, expanded && styles.colFull, villageFull && styles.hidden]}
          >
            <View style={styles.leftStack}>
              <SectionFx style={styles.weatherArea} seed={1}>
                <SwipeTabs tabs={LEFT_TOP_TABS} />
              </SectionFx>
              <SectionFx style={[styles.calendarArea, expanded && styles.hidden]} seed={2}>
                <CalendarWidget />
              </SectionFx>
            </View>
          </Animated.View>

          {/* Center: 단축키 치트시트 */}
          <Animated.View
            entering={FadeInUp.duration(500).delay(300)}
            style={[styles.colCenter, (expanded || villageFull) && styles.hidden]}
          >
            <SectionFx style={styles.fill} seed={3}>
              <ShortcutWidget />
            </SectionFx>
          </Animated.View>

          {/* Right: News + Claude Monitor */}
          <Animated.View
            entering={SlideInRight.duration(500).delay(150)}
            style={[styles.colRight, expanded && styles.hidden, villageFull && styles.colFull]}
          >
            <View style={styles.rightStack}>
              {/* <CanvasWidget /> */}
              <LiveVillageSection style={styles.newsArea} />
              <SectionFx style={[styles.sysArea, villageFull && styles.hidden]} seed={5}>
                <ClaudeMonitorWidget />
              </SectionFx>
            </View>
          </Animated.View>
        </View>
      </Animated.View>
      {/* 섹션들을 넘나드는 몽글이 (미디어·마을 전체화면 중엔 숨김) */}
      <RoamingCritter hidden={expanded || villageFull} />
      {/* 크로스 매치가 새로 써질 때 ohs 대시보드에서 찾아오는 후드 홀로그램 */}
      <CrossLinkGuest hidden={expanded || villageFull} />
      {/* 더블 탭 장난: 상대 펫이 장난치러 건너옴 / 내 펫이 다녀와서 보고 */}
      <PrankVisitor hidden={expanded || villageFull} />
      {/* ohs 가 폰으로 채팅하면 후드 캐릭터가 놀러와 그 말을 읽어 줌 */}
      <ChatVisitor hidden={expanded || villageFull} />
      <PrankReport hidden={expanded || villageFull} />
      <MuteToast />
      <CrossLinkToast />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0,
  },
  content: {
    flex: 1,
  },
  columns: {
    flex: 1,
    flexDirection: 'row',
    padding: SPACING.sm,
    gap: SPACING.sm,
  },
  colLeft: { flex: 22 },
  colCenter: { flex: 38 },
  colRight: { flex: 28 },
  colFull: { flex: 1 },
  hidden: { display: 'none' },
  fill: { flex: 1 },

  leftStack: { flex: 1, gap: SPACING.sm },
  weatherArea: { flex: 6 },
  calendarArea: { flex: 4 },

  rightStack: { flex: 1, gap: SPACING.sm },
  newsArea: { flex: 5 },
  sysArea: { flex: 5 },
});

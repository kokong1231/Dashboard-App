import React, { useEffect, useRef } from 'react';
import { GestureResponderEvent, StatusBar, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInUp, SlideInLeft, SlideInRight } from 'react-native-reanimated';
import { useWeatherStore } from '@/store/useWeatherStore';
import { useNewsStore } from '@/store/useNewsStore';
import { useNotionStore } from '@/store/useNotionStore';
import { useGitStore } from '@/store/useGitStore';
import { useClaudeStore } from '@/store/useClaudeStore';
import { useTechBriefStore } from '@/store/useTechBriefStore';
import { useMediaStore } from '@/store/useMediaStore';
import { useLinkStore } from '@/store/useLinkStore';
import { useDeckStore } from '@/store/useDeckStore';
import { useVillageStore } from '@/village/useVillageStore';
import MuteToast from '@/components/MuteToast';
import MatrixBackground from '@/components/MatrixBackground';
import HeaderBar from '@/components/HeaderBar';
import ScanBeam from '@/components/ScanBeam';
import GlitchView from '@/components/GlitchView';
import DigitalReveal from '@/components/DigitalReveal';
import WeatherWidget from '@/components/WeatherWidget';
import MediaDeckWidget from '@/components/MediaDeckWidget';
import EqualizerBars from '@/components/EqualizerBars';
import SwipeTabsPanel, { SwipeTab } from '@/components/SwipeTabsPanel';
import CalendarWidget from '@/components/CalendarWidget';
import NotionWidget from '@/components/NotionWidget';
import DeckWidget, { DeckTabBadge } from '@/components/DeckWidget';
import TechBriefWidget from '@/components/TechBriefWidget';
import NewsWidget from '@/components/NewsWidget';
import SysMonitorWidget from '@/components/SysMonitorWidget';
import GitPushToast from '@/components/GitPushToast';
import HoloCritter from '@/components/HoloCritter';
import CrossLinkGuest from '@/components/CrossLinkGuest';
import CrossLinkToast from '@/components/CrossLinkToast';
import PrankVisitor from '@/components/PrankVisitor';
import PrankReport from '@/components/PrankReport';
import { COLORS, SPACING } from '@/theme';
import { useInterval } from '@/hooks/useInterval';
import { useBriefSchedule } from '@/hooks/useBriefSchedule';

// 탭 라벨 옆 재생 표시 — 날씨 탭을 보고 있어도 미디어가 재생 중인지 알 수 있다
function MediaTabBadge() {
  const playing = useMediaStore(s => !!s.now?.playing);
  return playing ? <EqualizerBars active height={9} bars={3} /> : null;
}

// 좌측 상단 패널: 날씨 ↔ 미디어 덱 스와이프 탭
const LEFT_TOP_TABS: SwipeTab[] = [
  { key: 'weather', label: 'WEATHER', render: () => <WeatherWidget /> },
  {
    key: 'media',
    label: 'MEDIA',
    render: () => <MediaDeckWidget />,
    lazy: true,
    capturesHorizontalGestures: true,
    Badge: MediaTabBadge,
  },
];

// 중앙 상단 패널: Notion ↔ Mac 덱 탭 (Notion 보드는 카드 드래그가 있어 가로 제스처를 직접 쓴다)
const CENTER_TOP_TABS: SwipeTab[] = [
  {
    key: 'notion',
    label: 'NOTION',
    render: () => <NotionWidget />,
    capturesHorizontalGestures: true,
  },
  {
    key: 'deck',
    label: 'DECK',
    render: () => <DeckWidget />,
    lazy: true,
    Badge: DeckTabBadge,
    // 덱 페이지 넘기기 스와이프와 겹치지 않게 — 탭 전환은 탭 바로
    capturesHorizontalGestures: true,
  },
];

export default function DashboardScreen() {
  const fetchWeather = useWeatherStore(s => s.fetch);
  const fetchNews = useNewsStore(s => s.fetch);
  const fetchNotion = useNotionStore(s => s.fetch);
  const loadGit          = useGitStore(s => s.load);
  const loadGitActions   = useGitStore(s => s.loadActions);
  const gitActions       = useGitStore(s => s.actions);
  const fetchClaude      = useClaudeStore(s => s.fetch);
  const initTechBrief    = useTechBriefStore(s => s.init);
  const hydrateMedia     = useMediaStore(s => s.hydrate);
  const initLink         = useLinkStore(s => s.init);
  // 미디어 덱을 펼치면 좌측 컬럼만 남기고 나머지를 숨긴다 (WebView 는 다시 마운트되지 않는다)
  const expanded         = useMediaStore(s => s.expanded);
  // 마을 전체 화면은 같은 방식으로 오른쪽 위 패널만 남긴다
  const villageFull = useVillageStore(s => s.full);
  // 마을 탭이 보이는 동안엔 지도 위로 치지직·장난이 덮이지 않게 한다
  const villageVisible = useVillageStore(s => s.visible);

  // 화면을 다섯 손가락으로 터치하면 미디어 음소거 전환 (한 번의 터치 동작에 한 번만)
  const toggleMute = useMediaStore(s => s.toggleMute);
  const fiveFired = useRef(false);
  const onTouchStart = (e: GestureResponderEvent) => {
    // Android 에서 touches 에 이미 뗀 손가락이 남는 경우가 있어, 최근 0.8초 안에 닿은 것만 센다
    const { touches, timestamp } = e.nativeEvent;
    const live = touches.filter(t => Math.abs(timestamp - t.timestamp) < 800).length;
    if (!fiveFired.current && live >= 5) {
      fiveFired.current = true;
      toggleMute();
    }
  };
  const onTouchEnd = (e: GestureResponderEvent) => {
    if (e.nativeEvent.touches.length === 0) fiveFired.current = false;
  };

  // Adaptive polling interval: 10s when a run is in-progress, 30s otherwise
  const hasRunning = gitActions.some(a => a.status === 'in_progress');
  const actionsInterval = hasRunning ? 10000 : 30000;

  // Initial fetch
  useEffect(() => {
    fetchWeather();
    fetchNews();
    fetchNotion();
    loadGit();
    loadGitActions();
    fetchClaude();
    initTechBrief();
    hydrateMedia().finally(initLink);
    useDeckStore.getState().init();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push events: every 10 s — cheap thanks to ETag (304 costs 0 rate-limit)
  useInterval(() => {
    fetchWeather();
    fetchNews();
    fetchNotion();
    loadGit();
  }, 10000);

  // Tech Brief: 앱이 포그라운드일 때만 3시간마다 Claude 요약 생성
  useBriefSchedule();

  // Workflow runs: adaptive — 10s when in_progress, 30s otherwise
  useInterval(loadGitActions, actionsInterval);

  return (
    <View
      style={styles.root}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      <StatusBar
        hidden
        translucent
        backgroundColor="transparent"
        barStyle="light-content"
      />

      <Animated.View entering={FadeIn.duration(800)} style={styles.content}>
        {/* Header with Matrix rain clipped to header area only */}
        <View style={[styles.headerWrapper, villageFull && styles.hidden]}>
          <MatrixBackground containerHeight={42} streams={30} opacity={0.7} />
          <HeaderBar />
        </View>

        <View style={styles.columns}>
          {/* Left: Weather + Calendar */}
          <Animated.View
            entering={SlideInLeft.duration(600).delay(200)}
            style={[styles.colLeft, expanded && styles.colFull, villageFull && styles.hidden]}
          >
            <View style={styles.leftStack}>
              <GlitchView style={styles.weatherArea} seed={1}>
                <SwipeTabsPanel tabs={LEFT_TOP_TABS} />
              </GlitchView>
              <GlitchView style={[styles.calendarArea, expanded && styles.hidden]} seed={2}>
                <CalendarWidget />
              </GlitchView>
            </View>
          </Animated.View>

          {/* Center: Notion (top) + Tech Brief (bottom) */}
          <Animated.View
            entering={FadeInUp.duration(600).delay(400)}
            style={[styles.colCenter, (expanded || villageFull) && styles.hidden]}
          >
            <View style={styles.centerStack}>
              <GlitchView style={styles.notionArea} seed={3}>
                <SwipeTabsPanel tabs={CENTER_TOP_TABS} />
              </GlitchView>
              <GlitchView style={styles.briefArea} seed={4}>
                <TechBriefWidget />
              </GlitchView>
            </View>
          </Animated.View>

          {/* Right: News + SysMonitor */}
          <Animated.View
            entering={SlideInRight.duration(600).delay(200)}
            style={[styles.colRight, expanded && styles.hidden, villageFull && styles.colFull]}
          >
            <View style={styles.rightStack}>
              <GlitchView style={styles.newsArea} seed={5} hidden={villageFull || villageVisible}>
                <NewsWidget />
              </GlitchView>
              <GlitchView style={[styles.sysArea, villageFull && styles.hidden]} seed={6}>
                <SysMonitorWidget />
              </GlitchView>
            </View>
          </Animated.View>
        </View>
      </Animated.View>

      {/* 섹션을 넘나들며 오염된 신호를 패치하는 홀로그램 후드 캐릭터 (미디어·마을 전체화면 중엔 숨김) */}
      <HoloCritter hidden={expanded || villageFull} />
      {/* 크로스 매치가 새로 써질 때 jin 대시보드에서 전송돼 오는 몽글이 */}
      <CrossLinkGuest hidden={expanded || villageFull} />
      {/* 더블 탭 장난: 상대 펫이 장난치러 건너옴 / 내 펫이 다녀와서 보고 */}
      <PrankVisitor hidden={expanded || villageFull} />
      <PrankReport hidden={expanded || villageFull} />
      <ScanBeam />
      <GitPushToast />
      <DigitalReveal />
      <MuteToast />
      <CrossLinkToast />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    flex: 1,
  },
  columns: {
    flex: 1,
    flexDirection: 'row',
    padding: SPACING.xs,
    gap: SPACING.xs,
  },
  headerWrapper: {
    overflow: 'hidden',
    backgroundColor: COLORS.background,
  },
  colLeft: { flex: 22 },
  colCenter: { flex: 38 },
  colRight: { flex: 28 },
  colFull: { flex: 1 },
  hidden: { display: 'none' },

  // Left column stack
  leftStack: { flex: 1, gap: SPACING.xs },
  weatherArea: { flex: 6 },
  calendarArea: { flex: 4 },

  // Center column stack
  centerStack: { flex: 1, gap: SPACING.xs },
  notionArea: { flex: 1 },
  briefArea: { flex: 1 },

  // Right column stack
  rightStack: { flex: 1, gap: SPACING.xs },
  newsArea: { flex: 6 },
  sysArea: { flex: 4 },
});

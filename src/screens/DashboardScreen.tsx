import React, { useEffect } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInUp, SlideInLeft, SlideInRight } from 'react-native-reanimated';
import { useWeatherStore } from '@/store/useWeatherStore';
import { useNewsStore } from '@/store/useNewsStore';
import { useNotionStore } from '@/store/useNotionStore';
import { useGitStore } from '@/store/useGitStore';
import { useClaudeStore } from '@/store/useClaudeStore';
import { useTechBriefStore } from '@/store/useTechBriefStore';
import MatrixBackground from '@/components/MatrixBackground';
import HeaderBar from '@/components/HeaderBar';
import ScanBeam from '@/components/ScanBeam';
import GlitchView from '@/components/GlitchView';
import DigitalReveal from '@/components/DigitalReveal';
import WeatherWidget from '@/components/WeatherWidget';
import YouTubeMusicWidget from '@/components/YouTubeMusicWidget';
import SwipeTabsPanel, { SwipeTab } from '@/components/SwipeTabsPanel';
import CalendarWidget from '@/components/CalendarWidget';
import NotionWidget from '@/components/NotionWidget';
import TechBriefWidget from '@/components/TechBriefWidget';
import NewsWidget from '@/components/NewsWidget';
import SysMonitorWidget from '@/components/SysMonitorWidget';
import GitPushToast from '@/components/GitPushToast';
import { COLORS, SPACING } from '@/theme';
import { useInterval } from '@/hooks/useInterval';
import { useHourlyBrief } from '@/hooks/useHourlyBrief';

// 좌측 상단 패널: 날씨 ↔ YouTube Music 스와이프 탭
const LEFT_TOP_TABS: SwipeTab[] = [
  { key: 'weather', label: 'WEATHER', render: () => <WeatherWidget /> },
  {
    key: 'ytmusic',
    label: 'YT_MUSIC',
    render: () => <YouTubeMusicWidget />,
    lazy: true,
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
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push events: every 10 s — cheap thanks to ETag (304 costs 0 rate-limit)
  useInterval(() => {
    fetchWeather();
    fetchNews();
    fetchNotion();
    loadGit();
  }, 10000);

  // Tech Brief: 앱이 포그라운드일 때만 매 정각 Claude 요약 생성
  useHourlyBrief();

  // Workflow runs: adaptive — 10s when in_progress, 30s otherwise
  useInterval(loadGitActions, actionsInterval);

  return (
    <View style={styles.root}>
      <StatusBar
        hidden
        translucent
        backgroundColor="transparent"
        barStyle="light-content"
      />

      <Animated.View entering={FadeIn.duration(800)} style={styles.content}>
        {/* Header with Matrix rain clipped to header area only */}
        <View style={styles.headerWrapper}>
          <MatrixBackground containerHeight={42} streams={30} opacity={0.7} />
          <HeaderBar />
        </View>

        <View style={styles.columns}>
          {/* Left: Weather + Calendar */}
          <Animated.View entering={SlideInLeft.duration(600).delay(200)} style={styles.colLeft}>
            <View style={styles.leftStack}>
              <GlitchView style={styles.weatherArea} seed={1}>
                <SwipeTabsPanel tabs={LEFT_TOP_TABS} />
              </GlitchView>
              <GlitchView style={styles.calendarArea} seed={2}>
                <CalendarWidget />
              </GlitchView>
            </View>
          </Animated.View>

          {/* Center: Notion (top) + Tech Brief (bottom) */}
          <Animated.View entering={FadeInUp.duration(600).delay(400)} style={styles.colCenter}>
            <View style={styles.centerStack}>
              <GlitchView style={styles.notionArea} seed={3}>
                <NotionWidget />
              </GlitchView>
              <GlitchView style={styles.briefArea} seed={4}>
                <TechBriefWidget />
              </GlitchView>
            </View>
          </Animated.View>

          {/* Right: News + SysMonitor */}
          <Animated.View entering={SlideInRight.duration(600).delay(200)} style={styles.colRight}>
            <View style={styles.rightStack}>
              <GlitchView style={styles.newsArea} seed={5}>
                <NewsWidget />
              </GlitchView>
              <GlitchView style={styles.sysArea} seed={6}>
                <SysMonitorWidget />
              </GlitchView>
            </View>
          </Animated.View>
        </View>
      </Animated.View>

      <ScanBeam />
      <GitPushToast />
      <DigitalReveal />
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

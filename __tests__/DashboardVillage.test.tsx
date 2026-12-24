/**
 * @format
 */

// 마을 탭·전체 화면일 때 대시보드가 라이브 링크 칸(5)의 치지직을 끄는지
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import DashboardScreen from '../src/screens/DashboardScreen';
import GlitchView from '../src/components/GlitchView';
import { useVillageStore } from '../src/village/useVillageStore';

/* eslint-disable @typescript-eslint/no-require-imports */
jest.mock('react-native-reanimated', () => {
  const chain: object = new Proxy(function () {}, { get: () => () => chain });
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    FadeIn: chain,
    FadeInUp: chain,
    SlideInLeft: chain,
    SlideInRight: chain,
  };
});
jest.mock('../src/components/GlitchView', () => ({
  __esModule: true,
  default: (p: { children: unknown }) => p.children,
}));
jest.mock('../src/components/MuteToast', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/MatrixBackground', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/HeaderBar', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/ScanBeam', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/DigitalReveal', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/WeatherWidget', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/MediaDeckWidget', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/EqualizerBars', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/SwipeTabsPanel', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/CalendarWidget', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/NotionWidget', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/DeckWidget', () => ({
  __esModule: true,
  default: () => null,
  DeckTabBadge: () => null,
}));
jest.mock('../src/components/TechBriefWidget', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/NewsWidget', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/SysMonitorWidget', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/GitPushToast', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/HoloCritter', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/CrossLinkGuest', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/CrossLinkToast', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/PrankVisitor', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/PrankReport', () => ({ __esModule: true, default: () => null }));
// jest.mock 은 맨 위로 올라가므로 함수 선언이어야 한다
function mockStore(state: object) {
  const use = (sel: (s: object) => unknown) => sel(state);
  use.getState = () => state;
  return use;
}
function mockNoop() {}
jest.mock('../src/store/useWeatherStore', () => ({
  useWeatherStore: mockStore({ fetch: mockNoop }),
}));
jest.mock('../src/store/useNewsStore', () => ({ useNewsStore: mockStore({ fetch: mockNoop }) }));
jest.mock('../src/store/useNotionStore', () => ({
  useNotionStore: mockStore({ fetch: mockNoop }),
}));
jest.mock('../src/store/useClaudeStore', () => ({
  useClaudeStore: mockStore({ fetch: mockNoop }),
}));
jest.mock('../src/store/useTechBriefStore', () => ({
  useTechBriefStore: mockStore({ init: mockNoop }),
}));
jest.mock('../src/store/useLinkStore', () => ({ useLinkStore: mockStore({ init: mockNoop }) }));
jest.mock('../src/store/useDeckStore', () => ({ useDeckStore: mockStore({ init: mockNoop }) }));
jest.mock('../src/store/useGitStore', () => ({
  useGitStore: mockStore({ load: mockNoop, loadActions: mockNoop, actions: [] }),
}));
jest.mock('../src/store/useMediaStore', () => ({
  useMediaStore: mockStore({ expanded: false, hydrate: async () => {}, toggleMute: mockNoop }),
}));
jest.mock('../src/hooks/useInterval', () => ({ useInterval: () => {} }));
jest.mock('../src/hooks/useBriefSchedule', () => ({ useBriefSchedule: () => {} }));

test('마을 탭이나 전체 화면일 때 5번 칸의 치지직만 꺼진다', async () => {
  let r!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    r = ReactTestRenderer.create(<DashboardScreen />);
  });
  const off = () =>
    r.root
      .findAllByType(GlitchView)
      .filter(g => g.props.hidden)
      .map(g => g.props.seed);
  expect(off()).toEqual([]);
  act(() => useVillageStore.getState().setVisible(true));
  expect(off()).toEqual([5]);
  act(() => useVillageStore.setState({ visible: false, full: true }));
  expect(off()).toEqual([5]);
  act(() => useVillageStore.setState({ full: false }));
  expect(off()).toEqual([]);
  act(() => r.unmount());
});

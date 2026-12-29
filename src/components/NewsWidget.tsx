import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import LiveLinkWidget from './LiveLinkWidget';
import SwipeTabsPanel, { SwipeTab } from './SwipeTabsPanel';
import VillageTab from '@/village/VillageTab';
import { useVillageStore } from '@/village/useVillageStore';
import { useCrossLinkStore } from '@/store/useCrossLinkStore';
import { COLORS, FONTS } from '@/theme';

// ── CANVAS::DRAW — 사용 빈도가 낮아 임시 비활성화 ─────────────────────────────
// 다시 켜려면 아래 주석을 풀고 LIVE::LINK 탭에서 LiveLinkWidget 대신 그리면 된다.
// (CanvasPage.tsx 는 그대로 남겨 두었다.)
//
// import { useState } from 'react';
// import { StyleSheet, View } from 'react-native';
// import GlowBox from './GlowBox';
// import CanvasPage from './CanvasPage';
//
// function CanvasDrawWidget() {
//   const [panelSize, setPanelSize] = useState({ width: 0, height: 0 });
//   return (
//     <GlowBox title="◈ CANVAS::DRAW" style={styles.box} noPadding>
//       <View
//         style={{ flex: 1 }}
//         onLayout={e => {
//           const { width, height } = e.nativeEvent.layout;
//           if (width > 0 && height > 0) setPanelSize({ width, height });
//         }}>
//         {panelSize.width > 0 && (
//           <CanvasPage width={panelSize.width} height={panelSize.height} />
//         )}
//       </View>
//     </GlowBox>
//   );
// }
//
// const styles = StyleSheet.create({ box: { flex: 1 } });

// 탭 라벨 옆 표시 — 라이브 링크를 보고 있어도 마을이 계시를 받들어 일하는 중인지 알 수 있다
function VillageTabBadge() {
  const working = useVillageStore(st => st.working);
  return working ? <Text style={badgeStyles.text}>⚒</Text> : null;
}

const badgeStyles = StyleSheet.create({
  text: { fontFamily: FONTS.mono, fontSize: 9, color: COLORS.amber },
});

const VILLAGE_INDEX = 1;
const TABS: SwipeTab[] = [
  { key: 'link', label: 'LIVE::LINK', render: () => <LiveLinkWidget /> },
  {
    key: 'village',
    label: 'VILLAGE',
    render: () => <VillageTab />,
    Badge: VillageTabBadge,
    lazy: true,
    // 지도 끌기는 페이지가 쓴다 — 탭 전환은 탭 바로
    capturesHorizontalGestures: true,
  },
];

/** 우측 상단 섹션: 라이브 링크(상대와 서로 보고 있는 콘텐츠·Claude 성향 분석) ↔ 펫 마을 */
export default function NewsWidget() {
  const [index, setIndex] = useState(0);
  const full = useVillageStore(s => s.full);
  const setFull = useVillageStore(s => s.setFull);
  const setVisible = useVillageStore(s => s.setVisible);

  const onIndexChange = useCallback(
    (i: number) => {
      setIndex(i);
      setVisible(i === VILLAGE_INDEX);
      // 교차 매칭 연출 중에 마을을 열면 지도를 덮지 않게 바로 완성본으로
      const cross = useCrossLinkStore.getState();
      if (i === VILLAGE_INDEX && cross.phase !== 'idle') cross.abort();
    },
    [setVisible],
  );

  // 교차 매칭 연출은 라이브 링크에서 벌어진다 — 첫 탭으로 돌아오고, 끝나도 되돌리지 않는다
  useEffect(
    () =>
      useCrossLinkStore.subscribe((st, prev) => {
        if (prev.phase !== 'idle' || st.phase === 'idle') return;
        setIndex(0);
        setFull(false);
        setVisible(false);
      }),
    [setFull, setVisible],
  );

  // 대시보드가 내려가면 다음엔 첫 탭부터 — 칸을 가린 채로 남기지 않는다
  useEffect(() => () => setVisible(false), [setVisible]);

  return (
    <SwipeTabsPanel tabs={TABS} index={index} onIndexChange={onIndexChange} hideTabBar={full} />
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { StyleProp, StyleSheet, Text, ViewStyle } from 'react-native';
import LiveLinkWidget from './LiveLinkWidget';
import SectionFx from './SectionFx';
import SwipeTabs, { SwipeTab } from './SwipeTabs';
import VillageTab from '@/village/VillageTab';
import { useVillageStore } from '@/village/useVillageStore';
import { LIVE_LINK_SECTION, useCrossLinkStore } from '@/store/useCrossLinkStore';
import { COLORS } from '@/theme';

// 탭 라벨 옆 표시 — 라이브 링크를 보고 있어도 마을이 계시를 받들어 일하는 중인지 알 수 있다
function VillageTabBadge() {
  const working = useVillageStore(st => st.working);
  return working ? <Text style={badgeStyles.text}>⚒</Text> : null;
}

const badgeStyles = StyleSheet.create({
  text: { fontSize: 10, color: COLORS.warning },
});

const VILLAGE_INDEX = 1;
const TABS: SwipeTab[] = [
  { key: 'link', label: '라이브 링크', render: () => <LiveLinkWidget /> },
  {
    key: 'village',
    label: '마을',
    render: () => <VillageTab />,
    Badge: VillageTabBadge,
    lazy: true,
    // 지도 끌기는 페이지가 쓴다 — 탭 전환은 탭 바로
    capturesHorizontalGestures: true,
  },
];

/** 우측 상단 섹션: 라이브 링크 ↔ 펫 마을 */
export default function LiveVillageSection({ style }: { style?: StyleProp<ViewStyle> }) {
  const [index, setIndex] = useState(0);
  const full = useVillageStore(s => s.full);
  const villageShown = useVillageStore(s => s.visible);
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

  return (
    // 지도를 덮지 않게: 마을이 보이면 쌓임 효과와 장난 연출을 끈다
    <SectionFx style={style} seed={LIVE_LINK_SECTION} calm={villageShown}>
      <SwipeTabs tabs={TABS} index={index} onIndexChange={onIndexChange} hideTabBar={full} />
    </SectionFx>
  );
}

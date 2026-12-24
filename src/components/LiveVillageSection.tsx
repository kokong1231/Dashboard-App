import React, { useCallback, useEffect, useState } from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import LiveLinkWidget from './LiveLinkWidget';
import SectionFx from './SectionFx';
import SwipeTabs, { SwipeTab } from './SwipeTabs';
import VillageTab from '@/village/VillageTab';
import { useVillageStore } from '@/village/useVillageStore';
import { LIVE_LINK_SECTION, useCrossLinkStore } from '@/store/useCrossLinkStore';

const VILLAGE_INDEX = 1;
const TABS: SwipeTab[] = [
  { key: 'link', label: '라이브 링크', render: () => <LiveLinkWidget /> },
  {
    key: 'village',
    label: '마을',
    render: () => <VillageTab />,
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
      }),
    [setFull],
  );

  return (
    // 지도를 덮지 않게: 마을이 보이면 쌓임 효과를, 전체 화면에선 장난 연출도 끈다
    <SectionFx style={style} seed={LIVE_LINK_SECTION} calm={villageShown} noPrank={full}>
      <SwipeTabs tabs={TABS} index={index} onIndexChange={onIndexChange} hideTabBar={full} />
    </SectionFx>
  );
}

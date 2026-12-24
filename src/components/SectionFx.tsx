import React, { useCallback, useRef } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import SeasonFall from './SeasonFall';
import SeasonPile from './SeasonPile';
import PrankSection from './PrankFx';
import { RADIUS } from '@/theme';
import { sectionRects } from '@/utils/sectionRects';
import { useFallKind } from '@/hooks/useFallKind';

interface Props {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** 섹션 식별자 — 꽃잎 타이밍 분산과 캐릭터 이동 대상 등록에 쓴다 */
  seed: number;
  petals?: boolean;
  /** 쌓임·내림 효과를 감춘다 (마을 지도를 덮지 않게) */
  calm?: boolean;
  /** 상대 펫의 장난 연출을 감춘다 */
  noPrank?: boolean;
}

/**
 * main 의 GlitchView 에 대응하는 jin 섹션 연출 래퍼.
 * 계절에 맞춰 눈·꽃잎·낙엽(비 오는 날엔 비)이 내려 바닥에 쌓이고,
 * 자기 위치를 등록해 몽글이가 넘어와 치우거나 갖고 놀 수 있게 한다.
 */
export default function SectionFx({
  children,
  style,
  seed,
  petals = true,
  calm = false,
  noPrank = false,
}: Props) {
  const ref = useRef<View>(null);
  const kind = useFallKind();

  const measure = useCallback(() => {
    ref.current?.measureInWindow((x, y, w, h) => {
      // 숨겨진(전체화면 모드) 섹션은 크기가 0 이라 대상에서 빠진다
      if (w > 60 && h > 60) sectionRects.set(seed, { x, y, w, h });
      else sectionRects.delete(seed);
    });
  }, [seed]);

  return (
    <View
      ref={ref}
      collapsable={false}
      style={[styles.root, style]}
      onLayout={() => {
        measure();
        // 진입 슬라이드 애니메이션이 끝난 뒤 위치로 한 번 더 갱신
        setTimeout(measure, 1800);
      }}
    >
      {/* 상대 펫의 장난이 걸리면 내용물이 뒤집히거나 낙서가 덮인다 */}
      <PrankSection seed={seed} off={noPrank}>
        {children}
      </PrankSection>
      {/* 감출 때도 내리지 않는다 — 크기가 0 이 되어 알갱이 애니메이션만 멈춘다 */}
      <View
        testID="section-fx-effects"
        style={[StyleSheet.absoluteFill, calm && styles.hidden]}
        pointerEvents="none"
      >
        <SeasonPile seed={seed} kind={kind} />
        {petals && <SeasonFall seed={seed} kind={kind} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { borderRadius: RADIUS.md, overflow: 'hidden' },
  hidden: { display: 'none' },
});

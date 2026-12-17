import React, { useCallback, useRef } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import PetalRain from './PetalRain';
import PollenDust from './PollenDust';
import { RADIUS } from '@/theme';
import { sectionRects } from '@/utils/sectionRects';

interface Props {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** 섹션 식별자 — 꽃잎 타이밍 분산과 캐릭터 이동 대상 등록에 쓴다 */
  seed: number;
  petals?: boolean;
}

/**
 * main 의 GlitchView 에 대응하는 jin 섹션 연출 래퍼.
 * 가끔 꽃잎이 흩날리고, 오래 비워 두면 꽃가루가 쌓이며, 자기 위치를 등록해 몽글이가 넘어올 수 있게 한다.
 */
export default function SectionFx({ children, style, seed, petals = true }: Props) {
  const ref = useRef<View>(null);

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
      {children}
      <PollenDust seed={seed} />
      {petals && <PetalRain seed={seed} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { borderRadius: RADIUS.md, overflow: 'hidden' },
});

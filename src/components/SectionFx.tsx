import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import PetalRain from './PetalRain';
import Critter from './Critter';
import { RADIUS } from '@/theme';

interface Props {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  seed?: number;
  petals?: boolean;
  critter?: boolean;
}

/**
 * main 의 GlitchView 에 대응하는 jin 섹션 연출:
 * 가끔 흩날리는 꽃잎 + 하단을 돌아다니는 몽글이.
 */
export default function SectionFx({
  children,
  style,
  seed = 0,
  petals = true,
  critter = true,
}: Props) {
  return (
    <View style={[styles.root, style]}>
      {children}
      {petals && <PetalRain seed={seed} />}
      {critter && <Critter seed={seed} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { borderRadius: RADIUS.md, overflow: 'hidden' },
});

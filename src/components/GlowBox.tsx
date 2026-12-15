import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import DecodeText from './DecodeText';
import { COLORS, FONTS, SPACING } from '@/theme';

interface GlowBoxProps {
  children: React.ReactNode;
  title?: string;
  titleRight?: React.ReactNode;
  style?: ViewStyle;
  contentStyle?: ViewStyle;
  noPadding?: boolean;
  dim?: boolean;
}

export default function GlowBox({
  children,
  title,
  titleRight,
  style,
  contentStyle,
  noPadding = false,
  dim = false,
}: GlowBoxProps) {
  return (
    <View style={[styles.container, dim && styles.containerDim, style]}>
      {(title || titleRight) && (
        <View style={styles.titleBar}>
          <DecodeText style={styles.titleText} numberOfLines={1} duration={500}>
            {title ?? ''}
          </DecodeText>
          {typeof titleRight === 'string' ? (
            <Text style={styles.titleRight} numberOfLines={1}>
              {titleRight}
            </Text>
          ) : (
            titleRight ?? null
          )}
        </View>
      )}
      <View style={[styles.content, noPadding && styles.noPadding, contentStyle]}>
        {children}
      </View>
      {/* HUD 코너 브래킷 — 그림자(elevation) 대신 정적인 선으로 발광감을 낸다 */}
      <View style={[styles.corner, styles.cornerTL]} pointerEvents="none" />
      <View style={[styles.corner, styles.cornerTR]} pointerEvents="none" />
      <View style={[styles.corner, styles.cornerBL]} pointerEvents="none" />
      <View style={[styles.corner, styles.cornerBR]} pointerEvents="none" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.panel,
  },
  corner: {
    position: 'absolute',
    width: 9,
    height: 9,
    borderColor: COLORS.green,
  },
  cornerTL: { top: -1, left: -1, borderTopWidth: 1, borderLeftWidth: 1 },
  cornerTR: { top: -1, right: -1, borderTopWidth: 1, borderRightWidth: 1 },
  cornerBL: { bottom: -1, left: -1, borderBottomWidth: 1, borderLeftWidth: 1 },
  cornerBR: { bottom: -1, right: -1, borderBottomWidth: 1, borderRightWidth: 1 },
  containerDim: {
    borderColor: COLORS.borderDim,
  },
  titleBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderDim,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 5,
    backgroundColor: 'rgba(0, 255, 65, 0.04)',
  },
  titleText: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs,
    color: COLORS.greenBright,
    letterSpacing: 2,
    fontWeight: '700',
    flex: 1,
    textShadowColor: 'rgba(0, 255, 65, 0.55)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  titleRight: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs,
    color: COLORS.greenDim,
    letterSpacing: 1,
  },
  content: {
    padding: SPACING.sm,
    flex: 1,
  },
  noPadding: {
    padding: 0,
  },
});

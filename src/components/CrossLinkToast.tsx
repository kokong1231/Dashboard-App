import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';
import PulseText from './PulseText';
import { useCrossLinkStore } from '@/store/useCrossLinkStore';
import { COLORS, FONTS, SPACING } from '@/theme';

const SHOW_MS = 3600;

/** jin 의 펫이 전송돼 링크가 맺어지는 순간 화면 위쪽에 잠깐 뜨는 알림 */
export default function CrossLinkToast() {
  const [key, setKey] = useState<number | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsub = useCrossLinkStore.subscribe((st, prev) => {
      if (st.phase !== 'talk' || prev.phase === 'talk') return;
      setKey(st.key);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setKey(null), SHOW_MS);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (key === null) return null;
  return (
    <View style={styles.wrap} pointerEvents="none">
      <Animated.View
        key={key}
        entering={FadeInDown.duration(280)}
        exiting={FadeOutUp.duration(260)}
        style={styles.card}
      >
        <View style={styles.row}>
          <Text style={styles.tag}>{'⇄ LINK::RX'}</Text>
          <View style={{ flex: 1 }} />
          <Text style={styles.route}>{'jin ▶ ohs'}</Text>
        </View>
        <Text style={styles.title}>Jin의 펫이 전송되었습니다</Text>
        <PulseText style={styles.sub} duration={700}>
          {'> 크로스 매치 함께 작성 중..'}
        </PulseText>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', paddingTop: 58 },
  card: {
    minWidth: 300,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: 3,
    borderWidth: 1,
    borderColor: COLORS.cyan,
    backgroundColor: 'rgba(0, 10, 12, 0.95)',
    shadowColor: COLORS.cyan,
    shadowOpacity: 0.8,
    shadowRadius: 10,
    elevation: 8,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  tag: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs - 2,
    fontWeight: '900',
    letterSpacing: 1,
    color: COLORS.cyan,
  },
  route: { fontFamily: FONTS.mono, fontSize: FONTS.sizes.xs - 2, color: COLORS.greenDim },
  title: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.sm,
    fontWeight: '800',
    color: COLORS.white,
  },
  sub: { fontFamily: FONTS.mono, fontSize: FONTS.sizes.xs - 1, color: COLORS.green },
});

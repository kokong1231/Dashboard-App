import React, { useEffect } from 'react';
import { StatusBar, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import MatrixBackground from '@/components/MatrixBackground';
import { useDecodeText } from '@/hooks/useDecodeText';
import { RootStackParamList } from '@/navigation/RootNavigator';
import { COLORS, FONTS, SPACING } from '@/theme';
import { isPhone } from '@/utils/device';

type Props = NativeStackScreenProps<RootStackParamList, 'Splash'>;

// ── Timeline (ms) ─────────────────────────────────────────────────────────────

const DECODE_AT = 150;
const DECODE_MS = 900;
const LOAD_MS = 1500;
const FADE_AT = 1900;
const FADE_MS = 350;
const NAV_AT = FADE_AT + FADE_MS;

const PHONE = isPhone();
// 폰은 대시보드 대신 펫 채팅으로 간다
const TITLE = PHONE ? 'PET LINK' : 'OHS DASHBOARD';
const NEXT = PHONE ? 'PetChat' : 'Home';

export default function SplashScreen({ navigation }: Props) {
  const title = useDecodeText(TITLE, DECODE_MS, DECODE_AT);

  const progress = useSharedValue(0);
  const rootOpacity = useSharedValue(1);

  useEffect(() => {
    progress.value = withDelay(
      DECODE_AT,
      withTiming(1, { duration: LOAD_MS, easing: Easing.inOut(Easing.cubic) }),
    );
    rootOpacity.value = withDelay(FADE_AT, withTiming(0, { duration: FADE_MS }));

    const id = setTimeout(() => navigation.replace(NEXT), NAV_AT);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rootStyle = useAnimatedStyle(() => ({ opacity: rootOpacity.value }));
  const barStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.value }] }));

  return (
    <Animated.View style={[styles.root, rootStyle]}>
      <StatusBar hidden />

      <MatrixBackground streams={24} opacity={0.32} />

      <View style={styles.center}>
        <Text style={styles.title} allowFontScaling={false}>
          {title}
        </Text>
        <View style={styles.track}>
          <Animated.View style={[styles.bar, barStyle]} />
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xxl,
    letterSpacing: 10,
    color: COLORS.green,
    textShadowColor: 'rgba(0, 255, 65, 0.75)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 14,
  },
  track: {
    width: 200,
    height: 1,
    marginTop: SPACING.xl,
    backgroundColor: COLORS.greenFaint,
  },
  bar: {
    flex: 1,
    backgroundColor: COLORS.green,
    transformOrigin: 'left',
  },
});

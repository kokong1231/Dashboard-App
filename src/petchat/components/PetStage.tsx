import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, FONTS } from '@/theme';
import PixelPet, { Mood } from './PixelPet';
import { BEAR, CAT, EyeShape } from '../sprites';
import { Bubble, GESTURE_LABEL, GestureName, useVisitStore } from '../visit';
import { LinkState } from '../presence';
import { NAMES } from '../config';
import { TouchKind, usePetLink } from '../petLink';

// 데스크톱 펫(src/touch.ts)과 같은 터치 목록 — jin 화면의 고양이에게도 똑같이 닿는다
const TOUCHES: { kind: TouchKind; icon: string; label: string }[] = [
  { kind: 'pet', icon: '✋', label: '쓰다듬기' },
  { kind: 'kiss', icon: '💋', label: '뽀뽀' },
  { kind: 'cheek', icon: '🤏', label: '볼 늘리기' },
  { kind: 'hearts', icon: '💗', label: '하트' },
  { kind: 'slap', icon: '👋', label: '탁!' },
];
const TOUCH_FX_MS: Record<TouchKind, number> = {
  pet: 1200,
  kiss: 1400,
  cheek: 1000,
  hearts: 2000,
  slap: 900,
};
const MENU_MS = 8000;

// ── 두 펫이 사는 무대 ─────────────────────────────────────────────────────────
// 왼쪽 집에 내 곰, 오른쪽에 jin 의 고양이. 채팅을 보내면 곰이 고양이에게 달려가
// 말을 전하고 한바탕 논 뒤 돌아온다 (상태는 visit 스토어가 정한다).

const PX = 4;
const SIZE = 16 * PX;
const EDGE = 22;
const GAP = 2;
export const STAGE_HEIGHT = 266;
const GROUND = 62; // 바닥선 아래 이름표 · 에너지 · 애정도 공간

interface Pop {
  id: number;
  text: string;
  side: 'self' | 'partner' | 'mid';
  big?: boolean;
}

type Eyes = EyeShape | null;

interface Props {
  partnerLink: LinkState;
  partnerWorking: boolean | null;
  partnerAway: boolean;
}

function PetStage({ partnerLink, partnerWorking, partnerAway }: Props) {
  const [width, setWidth] = useState(0);
  const phase = useVisitStore(s => s.phase);
  const phaseKey = useVisitStore(s => s.phaseKey);
  const walkMs = useVisitStore(s => s.walkMs);
  const gesture = useVisitStore(s => s.gesture);
  const selfBubble = useVisitStore(s => s.selfBubble);
  const partnerBubble = useVisitStore(s => s.partnerBubble);
  const partnerHop = useVisitStore(s => s.partnerHop);

  const partnerBattery = usePetLink(s => s.partnerBattery);
  const partnerLove = usePetLink(s => s.partnerLove);
  const selfBattery = usePetLink(s => s.selfBattery);
  const selfLove = usePetLink(s => s.selfLove);
  const partnerLoveGain = usePetLink(s => s.partnerLoveGain);
  const selfLoveGain = usePetLink(s => s.selfLoveGain);
  const touchedMe = usePetLink(s => s.touchedMe);
  const partnerPress = usePetLink(s => s.partnerPress);
  const partnerRevived = usePetLink(s => s.partnerRevived);
  const [menuOpen, setMenuOpen] = useState(false);
  const touchBusy = useRef(false);
  const menuTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 에너지 0 — 데스크톱에선 기절해 '살리기!' 를 기다린다
  const fainted = partnerBattery === 0 && partnerLink !== 'offline';

  const [selfMood, setSelfMood] = useState<Mood>('idle');
  const [partnerMood, setPartnerMood] = useState<Mood>('idle');
  const [selfEyes, setSelfEyes] = useState<Eyes>(null);
  const [partnerEyes, setPartnerEyes] = useState<Eyes>(null);
  const [pops, setPops] = useState<Pop[]>([]);
  const popSeq = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // 곰
  const sx = useSharedValue(EDGE);
  const sy = useSharedValue(0);
  const sRot = useSharedValue(0);
  const sLean = useSharedValue(0);
  // 고양이
  const py = useSharedValue(0);
  const pRot = useSharedValue(0);
  const pLean = useSharedValue(0);
  const pBlink = useSharedValue(1);
  const pFaint = useSharedValue(0);

  const homeX = EDGE;
  const partnerX = Math.max(EDGE + SIZE * 2, width - EDGE - SIZE);
  const meetX = partnerX - SIZE - GAP;

  const later = useCallback((ms: number, fn: () => void) => {
    const t = setTimeout(() => {
      timers.current = timers.current.filter(x => x !== t);
      fn();
    }, ms);
    timers.current.push(t);
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const pop = useCallback(
    (text: string, side: Pop['side'], ttl = 1300, big = false) => {
      const id = ++popSeq.current;
      setPops(p => [...p, { id, text, side, big }]);
      later(ttl, () => setPops(p => p.filter(x => x.id !== id)));
    },
    [later],
  );

  const hop = (h: number, ms = 360) =>
    withSequence(
      withTiming(-h, { duration: ms / 2, easing: Easing.out(Easing.quad) }),
      withTiming(0, { duration: ms / 2, easing: Easing.in(Easing.quad) }),
    );

  // ── 이동 ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!width) return;
    if (phase === 'going' || phase === 'returning') {
      const toward = phase === 'going' ? 1 : -1;
      cancelAnimation(sx);
      sx.value = withTiming(phase === 'going' ? meetX : homeX, {
        duration: walkMs,
        easing: Easing.inOut(Easing.quad),
      });
      // 통통 뛰며 달린다
      const steps = Math.max(1, Math.round(walkMs / 260));
      sy.value = withRepeat(hop(7, 260), steps, false);
      sRot.value = withTiming(6 * toward, { duration: 160 });
      setSelfMood('happy');
      setSelfEyes(phase === 'going' ? 'sparkle' : null);
      pop('💨', 'self', 700);
    } else if (phase === 'there') {
      sRot.value = withTiming(0, { duration: 160 });
      sy.value = withTiming(0, { duration: 120 });
      setSelfEyes(null);
      setPartnerMood('happy');
      later(1600, () => setPartnerMood('idle'));
    } else {
      sx.value = withTiming(homeX, { duration: 200 });
      sRot.value = withTiming(0, { duration: 160 });
      sy.value = withTiming(0, { duration: 120 });
      setSelfMood('idle');
      setSelfEyes(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phaseKey, width]);

  // 화면 폭이 바뀌면 자리만 다시 잡는다
  useEffect(() => {
    if (!width) return;
    const st = useVisitStore.getState().phase;
    if (st === 'home') sx.value = homeX;
    if (st === 'there') sx.value = meetX;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width]);

  // ── 놀기 (데스크톱 펫 ambient 의 만났을 때 놀이) ─────────────────────────
  useEffect(() => {
    if (!gesture) {
      setSelfEyes(null);
      setPartnerEyes(null);
      setSelfMood(phase === 'there' ? 'happy' : 'idle');
      setPartnerMood('idle');
      return;
    }
    runGesture(gesture.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gesture?.key]);

  const runGesture = (name: GestureName) => {
    setSelfMood('happy');
    setPartnerMood('happy');
    pop(GESTURE_LABEL[name], 'mid', 1500);
    switch (name) {
      case 'highFive':
        setSelfEyes('sparkle');
        setPartnerEyes('sparkle');
        sy.value = withSequence(hop(16, 420), withDelay(200, hop(9)));
        py.value = withSequence(hop(16, 420), withDelay(200, hop(9)));
        later(420, () => {
          setSelfEyes('star');
          setPartnerEyes('star');
          pop('✋', 'mid', 900, true);
          pop('✨', 'self');
          pop('✨', 'partner');
        });
        break;
      case 'kiss':
        setSelfEyes('sleepy');
        setPartnerEyes('sleepy');
        sLean.value = withSequence(withTiming(8, { duration: 450 }), withDelay(700, withTiming(0)));
        pLean.value = withSequence(
          withTiming(-8, { duration: 450 }),
          withDelay(700, withTiming(0)),
        );
        later(450, () => pop('💋', 'mid', 900, true));
        later(1150, () => {
          setSelfEyes('heart');
          setPartnerEyes('heart');
          pop('💗', 'self');
          later(160, () => pop('💕', 'partner'));
        });
        break;
      case 'headBump':
        setSelfEyes('squeeze');
        setPartnerEyes('squeeze');
        sLean.value = withSequence(
          withTiming(-6, { duration: 250 }),
          withTiming(9, { duration: 180, easing: Easing.in(Easing.quad) }),
          withTiming(-4, { duration: 220 }),
          withTiming(0, { duration: 300 }),
        );
        pLean.value = withSequence(
          withTiming(6, { duration: 250 }),
          withTiming(-9, { duration: 180, easing: Easing.in(Easing.quad) }),
          withTiming(4, { duration: 220 }),
          withTiming(0, { duration: 300 }),
        );
        later(430, () => {
          setSelfEyes('dizzy');
          setPartnerEyes('dizzy');
          pop('💥', 'mid', 800, true);
        });
        later(1100, () => {
          pop('💫', 'self');
          pop('💫', 'partner');
        });
        break;
      case 'dance': {
        setSelfEyes('happy');
        setPartnerEyes('happy');
        const sway = (dir: number) =>
          withRepeat(
            withSequence(
              withTiming(12 * dir, { duration: 220 }),
              withTiming(-12 * dir, { duration: 220 }),
            ),
            4,
            true,
          );
        sRot.value = withSequence(sway(1), withTiming(0, { duration: 160 }));
        pRot.value = withSequence(sway(-1), withTiming(0, { duration: 160 }));
        sy.value = withRepeat(hop(6, 440), 4, false);
        py.value = withRepeat(hop(6, 440), 4, false);
        for (let i = 0; i < 3; i++) {
          later(i * 550, () => {
            pop(i % 2 ? '♫' : '♪', 'self', 1400);
            pop(i % 2 ? '♪' : '♫', 'partner', 1400);
          });
        }
        break;
      }
      case 'nuzzle': {
        setSelfEyes('happy');
        setPartnerEyes('sleepy');
        const rub = (dir: number) =>
          withSequence(
            withTiming(6 * dir, { duration: 300 }),
            withRepeat(
              withSequence(
                withTiming(9 * dir, { duration: 180 }),
                withTiming(5 * dir, { duration: 180 }),
              ),
              3,
              false,
            ),
            withTiming(0, { duration: 300 }),
          );
        sLean.value = rub(1);
        pLean.value = rub(-1);
        sRot.value = withSequence(withTiming(8, { duration: 300 }), withDelay(1100, withTiming(0)));
        pRot.value = withSequence(
          withTiming(-8, { duration: 300 }),
          withDelay(1100, withTiming(0)),
        );
        later(500, () => pop('💕', 'self'));
        later(900, () => pop('☺️', 'partner'));
        break;
      }
      case 'chat': {
        const lines: [Pop['side'], string, Eyes][] = [
          ['self', '💬', 'wide'],
          ['partner', 'ㅋㅋ', 'happy'],
          ['self', '!!', 'sparkle'],
          ['partner', '😆', 'squeeze'],
        ];
        lines.forEach(([side, text, eyes], i) =>
          later(i * 600, () => {
            pop(text, side, 1000);
            const r = side === 'self' ? sRot : pRot;
            r.value = withSequence(
              withTiming(side === 'self' ? 7 : -7, { duration: 160 }),
              withTiming(0, { duration: 200 }),
            );
            if (side === 'self') setSelfEyes(eyes);
            else setPartnerEyes(eyes);
          }),
        );
        break;
      }
    }
  };

  // jin 의 말이 도착하면 고양이가 폴짝
  useEffect(() => {
    if (!partnerHop) return;
    py.value = withSequence(hop(12, 380), hop(6, 300));
    setPartnerMood('happy');
    setPartnerEyes('sparkle');
    later(1600, () => {
      setPartnerEyes(e => (e === 'sparkle' ? null : e));
      if (!useVisitStore.getState().gesture) setPartnerMood('idle');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partnerHop]);

  // 연결이 불안정하면 깜빡깜빡
  useEffect(() => {
    if (partnerLink === 'weak') {
      pBlink.value = withRepeat(
        withSequence(withTiming(0.35, { duration: 600 }), withTiming(0.8, { duration: 600 })),
        -1,
        true,
      );
    } else {
      cancelAnimation(pBlink);
      pBlink.value = withTiming(partnerLink === 'offline' ? 0.4 : 1, { duration: 300 });
    }
  }, [partnerLink, pBlink]);

  // ── 터치 · 인사 · 살리기 (데스크톱 펫에 이미 있는 기능을 그대로 보낸다) ──────
  const playTouch = (side: 'self' | 'partner', kind: TouchKind) => {
    const y = side === 'self' ? sy : py;
    const r = side === 'self' ? sRot : pRot;
    const setEyes = side === 'self' ? setSelfEyes : setPartnerEyes;
    const setMood = side === 'self' ? setSelfMood : setPartnerMood;
    const icon = TOUCHES.find(t => t.kind === kind)?.icon ?? '✋';
    pop(icon, side, 1000, true);
    switch (kind) {
      case 'pet':
        setEyes('happy');
        setMood('happy');
        r.value = withSequence(
          withTiming(-6, { duration: 200 }),
          withTiming(6, { duration: 260 }),
          withTiming(0, { duration: 200 }),
        );
        break;
      case 'kiss':
        setEyes('heart');
        setMood('happy');
        y.value = withSequence(hop(8, 320));
        later(300, () => pop('💕', side));
        break;
      case 'cheek':
        setEyes('squeeze');
        r.value = withSequence(
          withTiming(8, { duration: 120 }),
          withTiming(-8, { duration: 160 }),
          withTiming(0, { duration: 160 }),
        );
        break;
      case 'hearts':
        setEyes('heart');
        setMood('happy');
        ['💗', '💖', '💕'].forEach((h, i) => later(250 + i * 260, () => pop(h, side, 1100)));
        y.value = withSequence(hop(10, 340), hop(5, 260));
        break;
      case 'slap':
        setEyes('dizzy');
        setMood('surprised');
        r.value = withSequence(
          withTiming(-16, { duration: 80 }),
          withTiming(12, { duration: 120 }),
          withTiming(-6, { duration: 120 }),
          withTiming(0, { duration: 160 }),
        );
        break;
    }
    later(TOUCH_FX_MS[kind] + 300, () => {
      setEyes(null);
      setMood('idle');
    });
  };

  const touchPartner = (kind: TouchKind) => {
    setMenuOpen(false);
    if (fainted || touchBusy.current) return;
    touchBusy.current = true;
    later(TOUCH_FX_MS[kind], () => {
      touchBusy.current = false;
    });
    usePetLink.getState().sendTouch(kind);
    playTouch('partner', kind);
  };

  const openMenu = () => {
    if (fainted) return;
    setMenuOpen(true);
    if (menuTimer.current) clearTimeout(menuTimer.current);
    menuTimer.current = setTimeout(() => setMenuOpen(false), MENU_MS);
  };
  useEffect(
    () => () => {
      if (menuTimer.current) clearTimeout(menuTimer.current);
    },
    [],
  );

  const pressSelf = () => {
    usePetLink.getState().pressSelf();
    sy.value = withSequence(hop(9, 300));
    pop('👋', 'self', 900);
  };

  const revive = () => {
    if (usePetLink.getState().revivePartner()) pop('⚡', 'partner', 900, true);
  };

  // jin 쪽에서 일어난 일
  useEffect(() => {
    if (touchedMe) playTouch('self', touchedMe.kind);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [touchedMe?.key]);
  useEffect(() => {
    if (!partnerPress) return;
    py.value = withSequence(hop(9, 300));
    pop('👋', 'partner', 900);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partnerPress]);
  useEffect(() => {
    if (partnerLoveGain) pop('+5💖', 'partner', 1400);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partnerLoveGain]);
  useEffect(() => {
    if (selfLoveGain) pop('+5💖', 'self', 1400);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selfLoveGain]);
  useEffect(() => {
    if (!partnerRevived) return;
    py.value = withSequence(hop(16, 420), hop(7, 300));
    pop('✨ 부활!', 'partner', 1500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partnerRevived]);
  useEffect(() => {
    pFaint.value = withTiming(fainted ? 1 : 0, { duration: 400 });
    if (fainted) setMenuOpen(false);
  }, [fainted, pFaint]);

  const selfStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: sx.value + sLean.value },
      { translateY: sy.value },
      { rotate: `${sRot.value}deg` },
    ],
  }));
  const selfFollow = useAnimatedStyle(() => ({ transform: [{ translateX: sx.value }] }));
  const partnerStyle = useAnimatedStyle(() => ({
    opacity: pBlink.value,
    transform: [
      { translateX: pLean.value },
      { translateY: py.value },
      { translateY: pFaint.value * 2 },
      { rotate: `${pRot.value + pFaint.value * 80}deg` },
    ],
  }));

  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));

  const partnerAsleep = partnerLink === 'offline';
  const partnerStatus = partnerAsleep
    ? '💤'
    : fainted
    ? '😵 기절'
    : partnerAway
    ? '🚶 자리비움'
    : partnerWorking
    ? '⌨ 작업 중'
    : partnerWorking === false
    ? '☕ 쉬는 중'
    : '';
  // 곰이 옆에 있을 땐 고양이 말풍선을 한 칸 위로
  const stackPartner = !!selfBubble && phase !== 'home';
  const stacked = stackPartner && !!partnerBubble;
  const bubbleMax = Math.max(140, Math.min(width * 0.64, 300));
  const anchorRight = phase === 'there' || phase === 'going';

  return (
    <View style={styles.stage} onLayout={onLayout}>
      <View style={styles.grid} pointerEvents="none" />
      <View style={styles.ground} />

      {width > 0 && (
        <>
          {/* jin 의 고양이 */}
          <View style={[styles.slot, { left: partnerX }]}>
            <Pressable
              onPress={() => touchPartner('pet')}
              onLongPress={openMenu}
              delayLongPress={350}
              disabled={partnerAsleep}
            >
              <Animated.View style={partnerStyle}>
                <PixelPet
                  sprite={CAT}
                  px={PX}
                  mood={fainted ? 'idle' : partnerMood}
                  eyes={fainted ? 'dizzy' : partnerEyes}
                />
              </Animated.View>
            </Pressable>
            <Text style={styles.name} numberOfLines={1}>
              {NAMES.partner}
            </Text>
            <Gauges battery={partnerBattery} love={partnerLove} />
            {!!partnerStatus && (
              <Text style={styles.status} numberOfLines={1}>
                {partnerStatus}
              </Text>
            )}
            {partnerBubble && (
              <SpeechBubble
                key={partnerBubble.key}
                bubble={partnerBubble}
                maxWidth={bubbleMax}
                anchor="right"
                lift={stackPartner ? 58 : 0}
                tone="partner"
                lines={stacked ? 2 : 4}
              />
            )}
          </View>

          {/* 내 곰 */}
          <Animated.View style={[styles.slot, { left: 0 }, selfFollow]}>
            <Text style={styles.name} numberOfLines={1}>
              {NAMES.self}
            </Text>
            <Gauges battery={selfBattery} love={selfLove} />
            {selfBubble && (
              <SpeechBubble
                key={selfBubble.key}
                bubble={selfBubble}
                maxWidth={bubbleMax}
                anchor={anchorRight ? 'right' : 'left'}
                lift={0}
                tone="self"
                lines={stacked ? 2 : 4}
              />
            )}
          </Animated.View>
          <Animated.View style={[styles.slot, { left: 0 }, selfStyle]}>
            <Pressable onPress={pressSelf}>
              <PixelPet sprite={BEAR} px={PX} mood={selfMood} eyes={selfEyes} />
            </Pressable>
          </Animated.View>

          {/* 길게 누르면 터치 고르기 */}
          {menuOpen && (
            <Animated.View
              entering={FadeIn.duration(140)}
              exiting={FadeOut.duration(140)}
              style={[styles.menu, { bottom: GROUND + SIZE + 10 }]}
            >
              {TOUCHES.map(t => (
                <Pressable
                  key={t.kind}
                  onPress={() => touchPartner(t.kind)}
                  style={({ pressed }) => [styles.menuBtn, pressed && styles.menuBtnOn]}
                >
                  <Text style={styles.menuIcon}>{t.icon}</Text>
                  <Text style={styles.menuLabel}>{t.label}</Text>
                </Pressable>
              ))}
            </Animated.View>
          )}

          {/* 에너지 0 으로 쓰러진 jin 펫 살리기 */}
          {fainted && (
            <Pressable
              onPress={revive}
              style={({ pressed }) => [
                styles.revive,
                { left: partnerX + SIZE / 2 - 46, bottom: GROUND + SIZE + 12 },
                pressed && styles.reviveOn,
              ]}
            >
              <Text style={styles.reviveText}>⚡ 살리기!</Text>
            </Pressable>
          )}

          {pops.map(p => (
            <FloatPop
              key={p.id}
              pop={p}
              x={
                p.side === 'partner'
                  ? partnerX + SIZE / 2
                  : p.side === 'mid'
                  ? partnerX - GAP / 2
                  : undefined
              }
              followX={p.side === 'self' ? sx : undefined}
            />
          ))}
        </>
      )}
    </View>
  );
}

// ── 에너지 · 애정도 (데스크톱 펫이 5초마다 알려 주는 값) ────────────────────

function Gauges({ battery, love }: { battery: number | null; love: number | null }) {
  return (
    <View style={styles.gauges} pointerEvents="none">
      <GaugeRow
        icon="⚡"
        value={battery}
        max={100}
        color={battery != null && battery <= 20 ? COLORS.red : COLORS.green}
      />
      <GaugeRow icon="💖" value={love} max={200} color="#FF6FA3" />
    </View>
  );
}

function GaugeRow({
  icon,
  value,
  max,
  color,
}: {
  icon: string;
  value: number | null;
  max: number;
  color: string;
}) {
  const pct = value == null ? 0 : Math.max(0, Math.min(1, value / max));
  return (
    <View style={styles.gaugeRow}>
      <Text style={styles.gaugeIcon}>{icon}</Text>
      <View style={styles.gaugeTrack}>
        <View style={[styles.gaugeFill, { width: `${pct * 100}%`, backgroundColor: color }]} />
      </View>
      <Text style={styles.gaugeNum}>{value == null ? '–' : value}</Text>
    </View>
  );
}

// ── 말풍선 ────────────────────────────────────────────────────────────────

function SpeechBubble({
  bubble,
  maxWidth,
  anchor,
  lift,
  tone,
  lines,
}: {
  bubble: Bubble;
  maxWidth: number;
  anchor: 'left' | 'right';
  lift: number;
  tone: 'self' | 'partner';
  lines: number;
}) {
  const side = anchor === 'left' ? { left: -6 } : { right: -6 };
  return (
    <Animated.View
      entering={FadeIn.duration(160)}
      exiting={FadeOut.duration(200)}
      style={[styles.bubbleWrap, side, { bottom: SIZE + 6 + lift, width: maxWidth }]}
      pointerEvents="none"
    >
      <View
        style={[
          styles.bubble,
          tone === 'self' ? styles.bubbleSelf : styles.bubblePartner,
          anchor === 'left' ? styles.alignStart : styles.alignEnd,
        ]}
      >
        <Text style={styles.bubbleText} numberOfLines={lines}>
          {bubble.text}
        </Text>
      </View>
      <View
        style={[
          styles.tail,
          tone === 'self' ? styles.tailSelf : styles.tailPartner,
          anchor === 'left' ? { left: SIZE / 2 } : { right: SIZE / 2 },
        ]}
      />
    </Animated.View>
  );
}

// ── 떠오르는 이모지 ────────────────────────────────────────────────────────

function FloatPop({ pop, x, followX }: { pop: Pop; x?: number; followX?: { value: number } }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) });
  }, [t]);
  const style = useAnimatedStyle(() => {
    const cx = followX ? followX.value + SIZE / 2 : x ?? 0;
    return {
      opacity: t.value < 0.7 ? 1 : 1 - (t.value - 0.7) / 0.3,
      transform: [
        { translateX: cx - 40 },
        { translateY: -t.value * 34 },
        { scale: pop.big ? 0.8 + t.value * 0.6 : 1 },
      ],
    };
  });
  return (
    <Animated.View
      style={[styles.pop, { bottom: SIZE + GROUND + (pop.big ? -18 : 2) }, style]}
      pointerEvents="none"
    >
      <Text style={[styles.popText, pop.big && styles.popBig]}>{pop.text}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  stage: {
    height: STAGE_HEIGHT,
    borderBottomWidth: 1,
    borderColor: COLORS.borderDim,
    backgroundColor: COLORS.backgroundAlt,
    overflow: 'hidden',
  },
  grid: {
    ...StyleSheet.absoluteFillObject,
    borderTopWidth: 1,
    borderColor: COLORS.greenFaint,
  },
  ground: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: GROUND,
    height: 1,
    backgroundColor: COLORS.border,
  },
  slot: {
    position: 'absolute',
    bottom: GROUND,
    width: SIZE,
    height: SIZE,
  },
  name: {
    position: 'absolute',
    top: SIZE + 4,
    left: -20,
    width: SIZE + 40,
    textAlign: 'center',
    color: COLORS.greenDim,
    fontFamily: FONTS.mono,
    fontSize: 12,
  },
  gauges: {
    position: 'absolute',
    top: SIZE + 19,
    left: -14,
    width: SIZE + 28,
  },
  gaugeRow: { flexDirection: 'row', alignItems: 'center', height: 11 },
  gaugeIcon: { fontSize: 8, width: 12, textAlign: 'center' },
  gaugeTrack: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.greenFaint,
    overflow: 'hidden',
  },
  gaugeFill: { height: 4, borderRadius: 2 },
  gaugeNum: {
    width: 22,
    textAlign: 'right',
    color: COLORS.greenDim,
    fontFamily: FONTS.mono,
    fontSize: 8,
  },
  menu: {
    position: 'absolute',
    right: 8,
    flexDirection: 'row',
    padding: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: COLORS.amber,
    backgroundColor: '#161006',
  },
  menuBtn: { alignItems: 'center', paddingHorizontal: 6, paddingVertical: 3, borderRadius: 4 },
  menuBtnOn: { backgroundColor: '#3a2a08' },
  menuIcon: { fontSize: 18 },
  menuLabel: { color: COLORS.amber, fontFamily: FONTS.mono, fontSize: 9, marginTop: 1 },
  revive: {
    position: 'absolute',
    width: 92,
    paddingVertical: 6,
    alignItems: 'center',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: COLORS.amber,
    backgroundColor: '#161006',
  },
  reviveOn: { backgroundColor: '#3a2a08' },
  reviveText: { color: COLORS.amber, fontFamily: FONTS.mono, fontSize: 13 },
  status: {
    position: 'absolute',
    top: SIZE + 44,
    left: -30,
    width: SIZE + 60,
    textAlign: 'center',
    color: COLORS.amberDim,
    fontFamily: FONTS.mono,
    fontSize: 10,
  },
  bubbleWrap: {
    position: 'absolute',
  },
  bubble: {
    maxWidth: '100%',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 4,
    borderWidth: 1,
  },
  alignStart: { alignSelf: 'flex-start' },
  alignEnd: { alignSelf: 'flex-end' },
  bubbleSelf: { backgroundColor: '#03140a', borderColor: COLORS.green },
  bubblePartner: { backgroundColor: '#161006', borderColor: COLORS.amber },
  bubbleText: {
    color: COLORS.white,
    fontFamily: FONTS.mono,
    fontSize: 14,
    lineHeight: 19,
  },
  tail: {
    position: 'absolute',
    bottom: -5,
    width: 9,
    height: 9,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    transform: [{ rotate: '45deg' }],
  },
  tailSelf: { backgroundColor: '#03140a', borderColor: COLORS.green },
  tailPartner: { backgroundColor: '#161006', borderColor: COLORS.amber },
  pop: {
    position: 'absolute',
    left: 0,
    width: 80,
    alignItems: 'center',
  },
  popText: { fontSize: 16, color: COLORS.white, fontFamily: FONTS.mono },
  popBig: { fontSize: 26 },
});

export default memo(PetStage);

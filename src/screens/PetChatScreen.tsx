import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardEvent,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, FONTS } from '@/theme';
import PetStage, { STAGE_HEIGHT } from '@/petchat/components/PetStage';
import ChatLog from '@/petchat/components/ChatLog';
import { usePetLink } from '@/petchat/petLink';
import { VisitPhase, useVisitStore } from '@/petchat/visit';
import { useHistoryStore } from '@/petchat/history';
import { useOutboxStore } from '@/petchat/outbox';
import { LinkState, classifyPartner, partnerLabel } from '@/petchat/presence';
import { CHAT_MAX_LEN, NAMES } from '@/petchat/config';

// ── 폰 전용: 펫 채팅 ─────────────────────────────────────────────────────────
// 대시보드 대신 채팅만. 보내면 내 곰이 jin 고양이에게 달려가 말을 전하고 놀다 온다.

function usePartnerLink() {
  const link = usePetLink();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const res = classifyPartner({
    now,
    connectedAt: link.connectedAt,
    lastSeen: link.partnerLastSeen,
    bye: link.partnerBye,
    reportedWeak: link.partnerWeak,
  });
  const offlineSince = link.partnerBye?.at ?? link.partnerLastSeen;
  return { ...res, label: partnerLabel(res, offlineSince, now) };
}

/**
 * 키보드가 가리는 만큼의 아래 여백.
 * targetSdk 36 이라 Android 15+ 에선 강제 edge-to-edge — 창이 줄지 않고 키보드가 위에 덮인다.
 * RN 의 키보드 높이는 내비게이션 바를 뺀 값이라 하단 inset 을 더하고,
 * 창이 실제로 줄어든 기기(구형 adjustResize)에선 줄어든 만큼을 빼서 0 이 되게 한다.
 */
function useKeyboardInset(bottomInset: number) {
  const [kb, setKb] = useState(0);
  const [rootH, setRootH] = useState(0);
  const [fullH, setFullH] = useState(0);
  useEffect(() => {
    const evShow = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const evHide = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const a = Keyboard.addListener(evShow, (e: KeyboardEvent) =>
      setKb(Math.round(e.endCoordinates.height + (Platform.OS === 'android' ? bottomInset : 0))),
    );
    const b = Keyboard.addListener(evHide, () => setKb(0));
    return () => {
      a.remove();
      b.remove();
    };
  }, [bottomInset]);
  const onLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    // 키보드가 없을 때의 높이를 기준으로 삼는다
    if (kb === 0 || h > fullH) setFullH(h);
    setRootH(h);
  };
  const shrunk = Math.max(0, fullH - rootH);
  const pad = kb > 0 ? Math.max(bottomInset, kb - shrunk) : bottomInset;
  return { pad, onLayout, open: kb > 0 };
}

// ── 입력 중엔 펫 무대를 접는다 ───────────────────────────────────────────────
// 키보드가 올라오면 무대를 얇은 상태 줄로 접어 채팅 목록이 넓게 보이게 한다.
// 무대는 계속 마운트돼 있어 걷기·놀기 연출과 타이머는 그대로 이어진다.

const MINI_H = 30;
const FOLD_MS = 220;

const MINI_TEXT: Record<VisitPhase, string> = {
  home: `🐻 ${NAMES.self}   ·   🐱 ${NAMES.partner}`,
  going: `🐻 → 🐱  ${NAMES.partner}에게 전하러 가는 중…`,
  there: `🐻💬🐱  ${NAMES.partner}랑 노는 중`,
  returning: `🐻 ←  돌아오는 중`,
};

function FoldingStage({
  folded,
  phase,
  onUnfold,
  children,
}: {
  folded: boolean;
  phase: VisitPhase;
  onUnfold: () => void;
  children: React.ReactNode;
}) {
  const f = useSharedValue(folded ? 1 : 0);
  useEffect(() => {
    f.set(withTiming(folded ? 1 : 0, { duration: FOLD_MS, easing: Easing.out(Easing.quad) }));
  }, [folded, f]);
  const boxStyle = useAnimatedStyle(() => ({
    height: STAGE_HEIGHT + (MINI_H - STAGE_HEIGHT) * f.value,
  }));
  const stageStyle = useAnimatedStyle(() => ({ opacity: 1 - f.value }));
  const miniStyle = useAnimatedStyle(() => ({ opacity: f.value }));
  return (
    <Animated.View style={[styles.fold, boxStyle]}>
      <Animated.View
        style={[styles.foldStage, stageStyle]}
        pointerEvents={folded ? 'none' : 'auto'}
      >
        {children}
      </Animated.View>
      <Animated.View style={[styles.mini, miniStyle]} pointerEvents={folded ? 'auto' : 'none'}>
        <Pressable onPress={onUnfold} style={styles.miniPress} hitSlop={6}>
          <Text style={styles.miniText} numberOfLines={1}>
            {MINI_TEXT[phase]}
          </Text>
          <Text style={styles.miniOpen}>▾ 펫 보기</Text>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

const DOT: Record<LinkState, string> = {
  online: COLORS.green,
  weak: COLORS.amber,
  offline: COLORS.red,
  unknown: COLORS.greenDim,
};

export default function PetChatScreen() {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset(insets.bottom);
  const [text, setText] = useState('');

  const start = usePetLink(s => s.start);
  const socketStatus = usePetLink(s => s.status);
  const partnerWorking = usePetLink(s => s.partnerWorking);
  const partnerAway = usePetLink(s => s.partnerAway);
  const partner = usePartnerLink();
  const phase = useVisitStore(s => s.phase);
  const say = useVisitStore(s => s.say);
  const lateUnseen = useHistoryStore(s => s.lateUnseen);
  const clearLate = useHistoryStore(s => s.clearLate);
  const waitingCount = useOutboxStore(s => s.items.length);

  useEffect(() => {
    start();
  }, [start]);

  // 엔터가 두 번 들어와도(하드웨어 키 · IME) 한 번만 보낸다
  const lastSent = useRef({ text: '', at: 0 });
  const send = () => {
    const t = text.trim();
    if (!t) return;
    const now = Date.now();
    if (lastSent.current.text === t && now - lastSent.current.at < 800) return;
    lastSent.current = { text: t, at: now };
    say(t);
    setText('');
  };

  const selfOnline = socketStatus === 'connected';
  const hint = !selfOnline
    ? '🔌 서버 연결 중… 보낸 말은 연결되면 전달돼요'
    : partner.state === 'offline'
    ? `💤 ${NAMES.partner} 펫이 꺼져 있어요 — 켜지면 전달돼요`
    : phase === 'there'
    ? '💬 같이 노는 중 — 더 쓰면 이어서 전해요'
    : phase === 'going'
    ? '🏃 전하러 가는 중…'
    : null;

  return (
    <View
      onLayout={keyboard.onLayout}
      style={[styles.root, { paddingTop: insets.top, paddingBottom: keyboard.pad }]}
    >
      <StatusBar hidden={false} barStyle="light-content" backgroundColor={COLORS.background} />

      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={[styles.dot, { backgroundColor: DOT[partner.state] }]} />
          <Text style={styles.title}>{NAMES.partner}</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {partner.label}
          </Text>
        </View>
        <View style={styles.headerRight}>
          {waitingCount > 0 && <Text style={styles.waiting}>⏳ {waitingCount}</Text>}
          <Text style={[styles.link, !selfOnline && styles.linkOff]}>
            {selfOnline ? 'LINK ●' : 'LINK ○'}
          </Text>
        </View>
      </View>

      <FoldingStage folded={keyboard.open} phase={phase} onUnfold={Keyboard.dismiss}>
        <PetStage
          partnerLink={partner.state}
          partnerWorking={partnerWorking}
          partnerAway={partnerAway}
        />
      </FoldingStage>

      {lateUnseen > 0 && (
        <Pressable onPress={clearLate} style={styles.lateBanner}>
          <Text style={styles.lateText}>
            📬 오프라인 동안 {NAMES.partner}에게서 {lateUnseen}개 메시지가 왔어요 (점선 표시) · 닫기
          </Text>
        </Pressable>
      )}

      <ChatLog
        partnerAsleep={partner.state === 'offline'}
        selfOffline={socketStatus !== 'connected'}
      />

      {hint && <Text style={styles.hint}>{hint}</Text>}

      <View style={styles.composer}>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder={`${NAMES.partner}에게 전할 말`}
          placeholderTextColor={COLORS.greenDim}
          maxLength={CHAT_MAX_LEN}
          multiline
          submitBehavior="submit"
          returnKeyType="send"
          onSubmitEditing={send}
          selectionColor={COLORS.green}
          cursorColor={COLORS.green}
        />
        <Pressable
          onPress={send}
          disabled={!text.trim()}
          style={({ pressed }) => [
            styles.sendBtn,
            !text.trim() && styles.sendDisabled,
            pressed && styles.sendPressed,
          ]}
        >
          <Text style={styles.sendText}>전송</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  fold: { overflow: 'hidden' },
  foldStage: { position: 'absolute', top: 0, left: 0, right: 0, height: STAGE_HEIGHT },
  mini: {
    ...StyleSheet.absoluteFillObject,
    height: MINI_H,
    borderBottomWidth: 1,
    borderColor: COLORS.borderDim,
    backgroundColor: COLORS.backgroundAlt,
  },
  miniPress: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
  miniText: { flexShrink: 1, fontFamily: FONTS.mono, fontSize: 12, color: COLORS.green },
  miniOpen: { marginLeft: 10, fontFamily: FONTS.mono, fontSize: 11, color: COLORS.greenDim },
  header: {
    height: 48,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderColor: COLORS.borderDim,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 9, height: 9, borderRadius: 5, marginRight: 8 },
  title: {
    color: COLORS.green,
    fontFamily: FONTS.mono,
    fontSize: 18,
    marginRight: 8,
  },
  sub: { color: COLORS.greenDim, fontFamily: FONTS.mono, fontSize: 12, flexShrink: 1 },
  waiting: { color: COLORS.amber, fontFamily: FONTS.mono, fontSize: 12, marginRight: 10 },
  link: { color: COLORS.green, fontFamily: FONTS.mono, fontSize: 11 },
  linkOff: { color: COLORS.red },
  lateBanner: {
    marginHorizontal: 12,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: COLORS.amber,
    borderRadius: 4,
    backgroundColor: '#161006',
  },
  lateText: { color: COLORS.amber, fontFamily: FONTS.mono, fontSize: 12 },
  hint: {
    color: COLORS.greenDim,
    fontFamily: FONTS.mono,
    fontSize: 11,
    paddingHorizontal: 14,
    paddingBottom: 4,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderColor: COLORS.borderDim,
  },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 110,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 4,
    color: COLORS.white,
    fontFamily: FONTS.mono,
    fontSize: 15,
    backgroundColor: COLORS.backgroundAlt,
  },
  sendBtn: {
    marginLeft: 8,
    height: 42,
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.green,
    borderRadius: 4,
    backgroundColor: COLORS.greenFaint,
  },
  sendDisabled: { opacity: 0.4 },
  sendPressed: { backgroundColor: COLORS.greenDim },
  sendText: { color: COLORS.green, fontFamily: FONTS.mono, fontSize: 15 },
});

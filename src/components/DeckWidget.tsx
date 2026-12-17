import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import GlowBox from './GlowBox';
import { createDeckApi } from '@/api/deckApi';
import { useDeckStore } from '@/store/useDeckStore';
import {
  DeckButton,
  deckPages,
  isCompactGrid,
  resolvePageIndex,
  swipePageIndex,
} from '@/utils/deck';
import { COLORS, FONTS, SPACING } from '@/theme';

// 셀 누름(탭)과 구분되도록 이만큼 가로로 움직여야 페이지 스와이프로 잡는다
const SWIPE_CAPTURE_PX = 20;
const OK_FLASH_MS = 300;
const ERROR_MS = 2500;

// 탭 라벨 옆 연결 상태 점 — 다른 탭을 보고 있어도 Mac 연결 여부를 알 수 있다
export function DeckTabBadge() {
  const conn = useDeckStore(s => s.conn);
  if (conn === 'unpaired') return null;
  const color = conn === 'online' ? COLORS.green : conn === 'offline' ? COLORS.red : COLORS.amber;
  return <View style={[styles.dot, { backgroundColor: color }]} />;
}

function PairForm() {
  const pair = useDeckStore(s => s.pair);
  const lastError = useDeckStore(s => s.lastError);
  const [host, setHost] = useState(useDeckStore.getState().host ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    await pair(host, code);
    // 짝맺기에 성공하면 이 폼이 언마운트된다
    if (mounted.current) setBusy(false);
  };

  return (
    <View style={styles.pair}>
      <Text style={styles.hint}>Mac 에이전트 설정 페이지의 주소와 4자리 코드를 입력하세요</Text>
      <View style={styles.pairRow}>
        <TextInput
          style={[styles.input, styles.inputHost]}
          value={host}
          onChangeText={setHost}
          placeholder="192.168.0.12"
          placeholderTextColor={COLORS.greenFaint}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <TextInput
          style={[styles.input, styles.inputCode]}
          value={code}
          onChangeText={t => setCode(t.replace(/\D/g, '').slice(0, 4))}
          placeholder="0000"
          placeholderTextColor={COLORS.greenFaint}
          keyboardType="number-pad"
          maxLength={4}
        />
        <TouchableOpacity style={styles.btn} onPress={submit} disabled={busy}>
          <Text style={styles.btnText}>{busy ? '...' : 'CONNECT'}</Text>
        </TouchableOpacity>
      </View>
      {lastError ? <Text style={styles.error}>{lastError}</Text> : null}
    </View>
  );
}

interface CellProps {
  button: DeckButton | undefined;
  flash: 'ok' | 'fail' | undefined;
  live: boolean;
  accessibility: boolean;
  dim: boolean;
  compact: boolean;
  version: string | undefined;
  onPress: (b: DeckButton) => void;
}

function Cell({ button, flash, live, accessibility, dim, compact, version, onPress }: CellProps) {
  const host = useDeckStore(s => s.host);
  const token = useDeckStore(s => s.token);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const iconKey = `${button?.id}:${version}`;

  if (!button || button.type === 'empty') {
    return <View style={[styles.cell, styles.cellEmpty]} />;
  }

  const glyphStyle = [styles.glyph, compact && styles.glyphSm];
  const icon =
    button.type === 'app' && button.hasIcon && host && failedKey !== iconKey
      ? createDeckApi(host, token ?? undefined).iconSource(button.id, version)
      : null;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.cell,
        dim && styles.dim,
        pressed && styles.cellPressed,
        flash === 'ok' && styles.cellOk,
        flash === 'fail' && styles.cellFail,
      ]}
      onPress={() => onPress(button)}
    >
      {button.type === 'app' &&
        (icon ? (
          <Image
            source={icon}
            style={compact ? styles.iconSm : styles.icon}
            resizeMode="contain"
            onError={() => setFailedKey(iconKey)}
          />
        ) : (
          <Text style={glyphStyle}>▣</Text>
        ))}
      {button.type === 'shortcut' && (
        <Text style={glyphStyle} numberOfLines={1} adjustsFontSizeToFit>
          {button.keysLabel ?? '⌨'}
        </Text>
      )}
      {button.type === 'url' && <Text style={glyphStyle}>↗</Text>}
      {button.type === 'text' && <Text style={glyphStyle}>¶</Text>}
      <Text style={[styles.label, compact && styles.labelSm]} numberOfLines={1}>
        {button.label}
      </Text>
      {live && <View style={styles.live} />}
      {(button.type === 'shortcut' || button.type === 'text') && !accessibility && (
        <Text style={styles.warn}>⚠</Text>
      )}
    </Pressable>
  );
}

export default function DeckWidget() {
  const host = useDeckStore(s => s.host);
  const conn = useDeckStore(s => s.conn);
  const deck = useDeckStore(s => s.deck);
  const running = useDeckStore(s => s.running);
  const accessibility = useDeckStore(s => s.accessibility);
  const run = useDeckStore(s => s.run);
  const refresh = useDeckStore(s => s.refresh);
  const openSettings = useDeckStore(s => s.openSettings);
  const setHost = useDeckStore(s => s.setHost);
  const unpair = useDeckStore(s => s.unpair);

  const [flash, setFlash] = useState<Record<string, 'ok' | 'fail'>>({});
  const [error, setError] = useState<string | null>(null);
  const [settingsFlash, setSettingsFlash] = useState<'ok' | 'fail' | null>(null);
  const settingsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [menu, setMenu] = useState<'closed' | 'menu' | 'address'>('closed');
  const [addr, setAddr] = useState('');
  const [addrBad, setAddrBad] = useState(false);
  // 보고 있는 페이지: id 로 따라가고, 그 페이지가 사라지면 같은 위치(범위 안)로
  const [pageSel, setPageSel] = useState<{ id: string | null; index: number }>({
    id: null,
    index: 0,
  });
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const errTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const map = timers.current;
    return () => {
      mounted.current = false;
      Object.values(map).forEach(clearTimeout);
      if (errTimer.current) clearTimeout(errTimer.current);
      if (settingsTimer.current) clearTimeout(settingsTimer.current);
    };
  }, []);

  const showError = useCallback((msg: string) => {
    setError(msg);
    if (errTimer.current) clearTimeout(errTimer.current);
    errTimer.current = setTimeout(() => setError(null), ERROR_MS);
  }, []);

  const onOpenSettings = useCallback(async () => {
    const res = await openSettings();
    if (!mounted.current) return;
    setSettingsFlash(res.ok ? 'ok' : 'fail');
    if (settingsTimer.current) clearTimeout(settingsTimer.current);
    settingsTimer.current = setTimeout(
      () => setSettingsFlash(null),
      res.ok ? OK_FLASH_MS : ERROR_MS,
    );
    if (!res.ok) showError(`설정창: ${res.error ?? '열지 못했습니다'}`);
  }, [openSettings, showError]);

  const onPress = useCallback(
    async (b: DeckButton) => {
      const res = await run(b.id);
      if (!mounted.current) return;
      setFlash(f => ({ ...f, [b.id]: res.ok ? 'ok' : 'fail' }));
      clearTimeout(timers.current[b.id]);
      timers.current[b.id] = setTimeout(
        () =>
          setFlash(f => {
            const rest = { ...f };
            delete rest[b.id];
            return rest;
          }),
        res.ok ? OK_FLASH_MS : ERROR_MS,
      );
      if (!res.ok) showError(`${b.label}: ${res.error ?? '실행하지 못했습니다'}`);
    },
    [run, showError],
  );

  const pages = useMemo(() => deckPages(deck), [deck]);
  const pageIndex = resolvePageIndex(pages, pageSel);
  const page = pages[pageIndex];
  const nRows = page?.rows ?? 2;
  const nCols = page?.cols ?? 4;
  const compact = isCompactGrid(nRows, nCols);
  const bySlot = new Map<number, DeckButton>(page?.buttons.map(b => [b.slot, b]) ?? []);
  const rows = Array.from({ length: nRows }, (_, r) =>
    Array.from({ length: nCols }, (_, c) => bySlot.get(r * nCols + c)),
  );
  const selectPage = (i: number) => setPageSel({ id: pages[i]?.id ?? null, index: i });

  const gridPan = useMemo(
    () =>
      PanResponder.create({
        // 페이지가 2개 이상일 때만 가로 스와이프를 가로챈다 (셀 탭은 그대로)
        onMoveShouldSetPanResponderCapture: (_, g) =>
          pages.length > 1 &&
          Math.abs(g.dx) > SWIPE_CAPTURE_PX &&
          Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_, g) => {
          const next = swipePageIndex(pageIndex, g.dx, pages.length);
          if (next !== pageIndex) setPageSel({ id: pages[next]?.id ?? null, index: next });
        },
      }),
    [pages, pageIndex],
  );

  const unpaired = conn === 'unpaired';
  const dotColor =
    conn === 'online' ? COLORS.green : conn === 'offline' ? COLORS.red : COLORS.amber;

  const titleRight = unpaired ? (
    <Text style={styles.host}>NOT PAIRED</Text>
  ) : (
    <View style={styles.status}>
      <Pressable
        style={styles.status}
        onLongPress={() => setMenu(m => (m === 'closed' ? 'menu' : 'closed'))}
        delayLongPress={500}
        hitSlop={8}
      >
        <Text style={styles.host} numberOfLines={1}>
          {host}
        </Text>
        <View style={[styles.dot, { backgroundColor: dotColor }]} />
      </Pressable>
      <Pressable
        onPress={onOpenSettings}
        disabled={conn !== 'online'}
        hitSlop={8}
        style={({ pressed }) => [
          styles.setBtn,
          pressed && styles.cellPressed,
          settingsFlash === 'ok' && styles.setBtnOk,
          settingsFlash === 'fail' && styles.setBtnFail,
          conn !== 'online' && styles.dim,
        ]}
      >
        <Text style={styles.setBtnText}>⚙ SET</Text>
      </Pressable>
    </View>
  );

  const offline = conn === 'offline';

  const submitAddr = async () => {
    const ok = await setHost(addr);
    setAddrBad(!ok);
    if (ok) setMenu('closed');
  };

  return (
    <GlowBox title="◈ DECK::CTRL" titleRight={titleRight} style={styles.box}>
      {unpaired ? (
        <PairForm />
      ) : (
        <View style={styles.body}>
          {menu === 'menu' && (
            <View style={styles.menu}>
              <TouchableOpacity
                style={styles.btn}
                onPress={() => {
                  setAddr(host ?? '');
                  setAddrBad(false);
                  setMenu('address');
                }}
              >
                <Text style={styles.btnText}>주소 변경</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, styles.btnDanger]}
                onPress={() => {
                  setMenu('closed');
                  unpair();
                }}
              >
                <Text style={[styles.btnText, styles.btnTextDanger]}>연결 해제</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btn} onPress={() => setMenu('closed')}>
                <Text style={styles.btnText}>닫기</Text>
              </TouchableOpacity>
            </View>
          )}
          {menu === 'address' && (
            <View style={styles.menu}>
              <TextInput
                style={[styles.input, styles.inputHost, addrBad && styles.inputBad]}
                value={addr}
                onChangeText={setAddr}
                placeholder="192.168.0.12"
                placeholderTextColor={COLORS.greenFaint}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
              />
              <TouchableOpacity style={styles.btn} onPress={submitAddr}>
                <Text style={styles.btnText}>저장</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btn} onPress={() => setMenu('closed')}>
                <Text style={styles.btnText}>취소</Text>
              </TouchableOpacity>
            </View>
          )}
          {offline && (
            <TouchableOpacity style={styles.offline} onPress={refresh}>
              <Text style={styles.offlineText}>OFFLINE · RETRY</Text>
            </TouchableOpacity>
          )}
          {pages.length > 1 && (
            <View style={styles.pageStrip}>
              {pages.map((p, i) => (
                <Pressable
                  key={p.id}
                  onPress={() => selectPage(i)}
                  hitSlop={4}
                  style={[styles.pageTab, i === pageIndex && styles.pageTabActive]}
                >
                  <Text
                    style={[styles.pageTabText, i === pageIndex && styles.pageTabTextActive]}
                    numberOfLines={1}
                  >
                    {p.name}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          <View style={styles.grid} {...gridPan.panHandlers}>
            {rows.map((row, r) => (
              <View key={r} style={styles.row}>
                {row.map((b, c) => (
                  <Cell
                    key={`${page?.id}:${r * nCols + c}`}
                    button={b}
                    flash={b ? flash[b.id] : undefined}
                    live={!!b && running.includes(b.id)}
                    accessibility={accessibility}
                    dim={offline}
                    compact={compact}
                    version={deck?.version}
                    onPress={onPress}
                  />
                ))}
              </View>
            ))}
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </View>
      )}
    </GlowBox>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1 },
  body: { flex: 1, gap: SPACING.xs },
  status: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  host: { color: COLORS.greenDim, fontFamily: FONTS.mono, fontSize: FONTS.sizes.xs },
  dot: { width: 8, height: 8, borderRadius: 4 },
  setBtn: {
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  setBtnOk: { borderColor: COLORS.greenBright },
  setBtnFail: { borderColor: COLORS.red },
  setBtnText: { color: COLORS.green, fontFamily: FONTS.mono, fontSize: FONTS.sizes.xs },
  grid: { flex: 1, gap: SPACING.xs },
  row: { flex: 1, flexDirection: 'row', gap: SPACING.xs },
  cell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.backgroundAlt,
    padding: SPACING.xs,
    gap: 2,
  },
  cellEmpty: { borderColor: COLORS.borderDim, opacity: 0.4 },
  cellPressed: { backgroundColor: COLORS.greenFaint, borderColor: COLORS.borderBright },
  cellOk: { borderColor: COLORS.greenBright, borderWidth: 2 },
  cellFail: { borderColor: COLORS.red, borderWidth: 2 },
  dim: { opacity: 0.4 },
  icon: { width: 36, height: 36 },
  iconSm: { width: 24, height: 24 },
  glyph: {
    color: COLORS.green,
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.lg,
    maxWidth: '100%',
  },
  glyphSm: { fontSize: FONTS.sizes.sm },
  labelSm: { fontSize: 10 },
  pageStrip: { flexDirection: 'row', gap: SPACING.xs, flexWrap: 'wrap' },
  pageTab: {
    borderWidth: 1,
    borderColor: COLORS.borderDim,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 1,
  },
  pageTabActive: { borderColor: COLORS.borderBright, backgroundColor: COLORS.greenFaint },
  pageTabText: { color: COLORS.greenDim, fontFamily: FONTS.mono, fontSize: FONTS.sizes.xs },
  pageTabTextActive: { color: COLORS.green },
  label: {
    color: COLORS.white,
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.xs,
    textTransform: 'uppercase',
    maxWidth: '100%',
  },
  live: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.greenBright,
  },
  warn: { position: 'absolute', top: 2, left: 4, color: COLORS.amber, fontSize: FONTS.sizes.xs },
  error: { color: COLORS.red, fontFamily: FONTS.mono, fontSize: FONTS.sizes.xs },
  offline: {
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: COLORS.red,
    paddingHorizontal: SPACING.md,
    paddingVertical: 2,
  },
  offlineText: { color: COLORS.red, fontFamily: FONTS.mono, fontSize: FONTS.sizes.xs },
  menu: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  pair: { flex: 1, justifyContent: 'center', gap: SPACING.sm },
  pairRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  hint: { color: COLORS.greenDim, fontFamily: FONTS.mono, fontSize: FONTS.sizes.xs },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.green,
    fontFamily: FONTS.mono,
    fontSize: FONTS.sizes.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
  },
  inputHost: { flex: 1 },
  inputCode: { width: 90, textAlign: 'center' },
  inputBad: { borderColor: COLORS.red },
  btn: {
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
  },
  btnText: { color: COLORS.green, fontFamily: FONTS.mono, fontSize: FONTS.sizes.xs },
  btnDanger: { borderColor: COLORS.red },
  btnTextDanger: { color: COLORS.red },
});

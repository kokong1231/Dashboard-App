import React, { memo, useCallback, useMemo } from 'react';
import { FlatList, Image, ListRenderItem, StyleSheet, Text, View } from 'react-native';
import { COLORS, FONTS } from '@/theme';
import { ChatEntry, useHistoryStore } from '../history';
import { useOutboxStore } from '../outbox';
import { NAMES, SELF_ID } from '../config';
import { useVisitStore } from '../visit';
import { AVATAR, HoodAvatar, MongAvatar } from './ProfileAvatars';

/** 이만큼 떨어진 메시지는 같은 사람이어도 새 묶음 */
const GROUP_GAP_MS = 5 * 60_000;

// ── 대화 기록 (최신이 아래) ──────────────────────────────────────────────────

function dayKey(ts: number) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayLabel(ts: number) {
  const d = new Date(ts);
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(
    d.getDate(),
  ).padStart(2, '0')} (${days[d.getDay()]})`;
}

function timeLabel(ts: number) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

interface Row {
  entry: ChatEntry;
  /** 이 메시지 위에 날짜 구분선 */
  day: string | null;
  /** 같은 사람이 이어 보낸 묶음의 첫 메시지 — 이름 표시 */
  first: boolean;
  /** 묶음의 마지막 메시지 — 프로필 캐릭터 표시 */
  last: boolean;
}

function breaks(a: ChatEntry | undefined, b: ChatEntry | undefined) {
  return (
    !a ||
    !b ||
    a.who !== b.who ||
    dayKey(a.timestamp) !== dayKey(b.timestamp) ||
    Math.abs(b.timestamp - a.timestamp) > GROUP_GAP_MS
  );
}

function seedOf(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h);
}

interface Props {
  /** jin 펫이 꺼져 있음 — 몽글이가 존다 */
  partnerAsleep: boolean;
  /** 내 연결이 끊김 — 후드 눈빛이 흐려진다 */
  selfOffline: boolean;
}

function ChatLog({ partnerAsleep, selfOffline }: Props) {
  const entries = useHistoryStore(s => s.entries);
  const loaded = useHistoryStore(s => s.loaded);
  const pendingItems = useOutboxStore(s => s.items);
  const pending = useMemo(() => new Set(pendingItems.map(i => i.id)), [pendingItems]);

  // 뒤집힌 목록이라 최신부터
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    for (let i = entries.length - 1; i >= 0; i--) {
      const e = entries[i];
      const prev = entries[i - 1];
      out.push({
        entry: e,
        day: !prev || dayKey(prev.timestamp) !== dayKey(e.timestamp) ? dayLabel(e.timestamp) : null,
        first: breaks(prev, e),
        last: breaks(e, entries[i + 1]),
      });
    }
    return out;
  }, [entries]);

  // 맨 아래(최신) 프로필 캐릭터는 무대의 놀이 · 새 메시지에 함께 반응한다
  const gestureKey = useVisitStore(s => s.gesture?.key ?? 0);
  const partnerHop = useVisitStore(s => s.partnerHop);
  const newest = useMemo(() => {
    const ids: Record<string, string> = {};
    for (const r of rows) if (r.last && !ids[r.entry.who]) ids[r.entry.who] = r.entry.id;
    return ids;
  }, [rows]);

  const live = useMemo(
    () => ({ gestureKey, partnerHop, partnerAsleep, selfOffline, newest }),
    [gestureKey, partnerHop, partnerAsleep, selfOffline, newest],
  );

  const renderItem = useCallback<ListRenderItem<Row>>(
    ({ item }) => {
      const isNewest = live.newest[item.entry.who] === item.entry.id;
      const mine = item.entry.who === SELF_ID;
      return (
        <Message
          row={item}
          pending={pending.has(item.entry.id)}
          reactKey={isNewest ? live.gestureKey + (mine ? 0 : live.partnerHop) : 0}
          asleep={mine ? live.selfOffline : live.partnerAsleep}
        />
      );
    },
    [pending, live],
  );

  if (entries.length === 0) {
    return (
      <View style={styles.list}>
        {loaded && (
          <Text style={styles.empty}>
            {`아직 나눈 이야기가 없어요.\n한마디 적으면 ${NAMES.self}가 ${NAMES.partner}에게 전하러 가요.`}
          </Text>
        )}
      </View>
    );
  }

  return (
    <FlatList
      style={styles.list}
      contentContainerStyle={styles.content}
      data={rows}
      inverted
      keyExtractor={r => r.entry.id}
      renderItem={renderItem}
      extraData={live}
      keyboardShouldPersistTaps="handled"
    />
  );
}

const Message = memo(function Message({
  row,
  pending,
  reactKey,
  asleep,
}: {
  row: Row;
  pending: boolean;
  reactKey: number;
  asleep: boolean;
}) {
  const { entry: e, day, first, last } = row;
  const mine = e.who === SELF_ID;
  const meta = [
    timeLabel(e.timestamp),
    e.fromPc ? 'PC' : null,
    e.late ? '늦게 도착' : null,
    mine && !e.fromPc ? (pending ? '⏳ 전달 대기' : '✓') : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    // 뒤집힌 목록이어도 셀 안은 바로 서 있다 — 날짜 구분선을 메시지 위에
    <View>
      {day && <Text style={styles.day}>── {day} ──</Text>}
      <View
        style={[styles.line, mine ? styles.lineMine : styles.lineTheirs, last && styles.lineLast]}
      >
        {!mine && (
          <View style={styles.avatarSlot}>
            {last && (
              <MongAvatar
                seed={seedOf(e.id)}
                bornAt={e.timestamp}
                reactKey={reactKey}
                asleep={asleep}
              />
            )}
          </View>
        )}
        <View style={[styles.row, mine ? styles.rowMine : styles.rowTheirs]}>
          {first && (
            <Text style={[styles.who, mine && styles.whoMine]}>
              {mine ? NAMES.self : NAMES.partner}
            </Text>
          )}
          <View
            style={[
              styles.bubble,
              mine ? styles.bubbleMine : styles.bubbleTheirs,
              e.late && styles.bubbleLate,
              pending && styles.bubblePending,
            ]}
          >
            {e.imageUrl ? (
              <Image source={{ uri: e.imageUrl }} style={styles.image} resizeMode="contain" />
            ) : e.imageDropped ? (
              <Text style={styles.dropped}>🖼️ (지난 그림)</Text>
            ) : null}
            {!!e.text && <Text style={styles.text}>{e.text}</Text>}
          </View>
          <Text style={[styles.meta, mine && styles.metaMine]}>{meta}</Text>
        </View>
        {mine && (
          <View style={styles.avatarSlot}>
            {last && (
              <HoodAvatar
                seed={seedOf(e.id)}
                bornAt={e.timestamp}
                reactKey={reactKey}
                asleep={asleep}
              />
            )}
          </View>
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  list: { flex: 1 },
  content: { paddingHorizontal: 14, paddingVertical: 10 },
  empty: {
    textAlign: 'center',
    color: COLORS.greenDim,
    fontFamily: FONTS.mono,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 40,
  },
  day: {
    textAlign: 'center',
    color: COLORS.greenDim,
    fontFamily: FONTS.mono,
    fontSize: 11,
    marginVertical: 10,
  },
  line: { flexDirection: 'row', alignItems: 'flex-end', marginVertical: 2 },
  lineMine: { justifyContent: 'flex-end' },
  lineTheirs: { justifyContent: 'flex-start' },
  lineLast: { marginBottom: 8 },
  // 프로필 캐릭터 자리 — 묶음 안 다른 메시지는 빈칸으로 줄을 맞춘다
  avatarSlot: { width: AVATAR, marginHorizontal: 6, marginBottom: 16 },
  row: { maxWidth: '72%', flexShrink: 1 },
  rowMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  rowTheirs: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  who: {
    color: COLORS.amberDim,
    fontFamily: FONTS.mono,
    fontSize: 11,
    marginBottom: 2,
  },
  whoMine: { color: COLORS.greenDim },
  bubble: {
    borderWidth: 1,
    // 안드로이드는 dashed 를 뺀 뒤에도 남아 있어 명시적으로 되돌린다
    borderStyle: 'solid',
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  bubbleMine: { backgroundColor: '#03140a', borderColor: COLORS.border },
  bubbleTheirs: { backgroundColor: '#130e05', borderColor: 'rgba(255, 176, 0, 0.45)' },
  bubbleLate: { borderColor: COLORS.amber, borderStyle: 'dashed' },
  bubblePending: { opacity: 0.6, borderStyle: 'dashed' },
  text: {
    color: COLORS.white,
    fontFamily: FONTS.mono,
    fontSize: 15,
    lineHeight: 21,
  },
  image: { width: 180, height: 140, marginBottom: 4 },
  dropped: { color: COLORS.greenDim, fontFamily: FONTS.mono, fontSize: 12 },
  meta: {
    color: COLORS.greenDim,
    fontFamily: FONTS.mono,
    fontSize: 10,
    marginTop: 2,
  },
  metaMine: { textAlign: 'right' },
});

export default memo(ChatLog);

import { create } from 'zustand';
import { onLinkEvent } from './useLinkStore';
import { ARRIVE_MS, LEAVE_MS, LIVE_LINK_SECTION } from './useCrossLinkStore';
import { usePrankStore } from './usePrankStore';
import { isSectionBlocked, onBlockChange, sectionRects } from '@/utils/sectionRects';

// ── ohs 가 폰으로 보낸 채팅 → ohs 의 후드 캐릭터가 놀러와 읽어 준다 ────────────
// ohs 폰 앱이 펫에게 말을 전할 때 대시보드 링크로 함께 보내는 이벤트:
//   { who: 'ohs', eventType: 'petChatVisit', data: { id, text, ts } }
// 처음 온 말이면 후드 캐릭터가 패킷으로 건너와 한 섹션 바닥에 재조립되고,
// 쌓인 말을 차례로 말풍선으로 읽은 뒤 잠시 머물다 돌아간다.
// 머무는 동안 더 온 말은 이어서 읽고, 떠나는 중에 오면 다 떠난 뒤 다시 온다.

export const CHAT_VISIT_EVENT = 'petChatVisit';

export type ChatVisitPhase = 'idle' | 'arrive' | 'talk' | 'leave';

export interface ChatLine {
  id: string;
  text: string;
  key: number;
}

const LINGER_MS = 2600;
const QUEUE_MAX = 8;
const SEEN_MAX = 200;
const TEXT_MAX = 200;

/** 한 마디 보여 주는 시간 — 길이에 비례 */
export function lineMs(text: string): number {
  return Math.max(2600, Math.min(7000, 2000 + text.length * 90));
}

interface ChatVisitState {
  phase: ChatVisitPhase;
  /** 방문 회차 — 바뀌면 새 방문 */
  key: number;
  section: number;
  line: ChatLine | null;

  receive: (id: string, text: string) => void;
}

let queue: ChatLine[] = [];
let seen: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function after(ms: number, fn: () => void) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    fn();
  }, ms);
}

/** 놀러갈 섹션 — 넓은 섹션 중 무작위, 장난 중인 섹션은 피한다. 갈 곳이 없으면 null */
function pickSection(): number | null {
  const busy = usePrankStore.getState().inc.plan?.section;
  const ids = [...sectionRects.entries()]
    .filter(([id, r]) => r.w >= 220 && r.h >= 160 && id !== busy)
    .map(([id]) => id);
  // 가려진 섹션은 sectionRects 에 없다 — 기본 자리도 가려졌으면 가지 않는다
  if (ids.length === 0) return isSectionBlocked(LIVE_LINK_SECTION) ? null : LIVE_LINK_SECTION;
  return ids[Math.floor(Math.random() * ids.length)];
}

export const useChatVisitStore = create<ChatVisitState>((set, get) => {
  const speakNext = () => {
    const next = queue.shift();
    if (!next) {
      // 다 읽었으면 잠시 머물다 돌아간다
      set({ line: null });
      after(LINGER_MS, leave);
      return;
    }
    set({ line: next });
    after(lineMs(next.text), speakNext);
  };

  const leave = () => {
    set({ phase: 'leave', line: null });
    after(LEAVE_MS, () => {
      set({ phase: 'idle' });
      // 떠나는 사이 새 말이 왔으면 다시 온다
      if (queue.length) arrive();
    });
  };

  const arrive = () => {
    const section = pickSection();
    // 갈 곳이 없으면 말을 쌓아 둔 채 미룬다
    if (section === null) return set({ phase: 'idle', line: null });
    set({ phase: 'arrive', key: Date.now(), section, line: null });
    after(ARRIVE_MS, () => {
      set({ phase: 'talk' });
      speakNext();
    });
  };

  // 마을 탭이 섹션을 가리거나 풀 때
  onBlockChange(() => {
    const { phase, section, line } = get();
    if (phase === 'idle') {
      if (queue.length) arrive();
      return;
    }
    if (!isSectionBlocked(section)) return;
    const other = pickSection();
    if (other !== null) return set({ section: other });
    // 옮길 곳이 없으면 멈추고, 읽던 말은 다시 읽도록 되돌려 둔다
    if (timer) clearTimeout(timer);
    timer = null;
    if (line) queue = [line, ...queue];
    set({ phase: 'idle', line: null });
  });

  return {
    phase: 'idle',
    key: 0,
    section: LIVE_LINK_SECTION,
    line: null,

    receive: (id, text) => {
      if (seen.includes(id)) return;
      seen = [...seen, id].slice(-SEEN_MAX);
      queue = [...queue, { id, text: text.slice(0, TEXT_MAX), key: Date.now() }].slice(-QUEUE_MAX);
      const phase = get().phase;
      if (phase === 'idle') arrive();
      // 말을 다 하고 머무는 중이면 바로 이어서 읽는다
      else if (phase === 'talk' && !get().line) speakNext();
      // arrive / 말하는 중 / leave 는 순서대로 이어진다
    },
  };
});

onLinkEvent((type, data) => {
  if (type !== CHAT_VISIT_EVENT) return;
  const d = (data ?? {}) as Record<string, unknown>;
  const id = typeof d.id === 'string' ? d.id : '';
  const text = typeof d.text === 'string' ? d.text.trim() : '';
  if (!id || !text) return;
  useChatVisitStore.getState().receive(id, text);
});

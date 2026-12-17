import { create } from 'zustand';
import { TouchKind, onPartnerChat, usePetLink } from './petLink';

// ── 말 전하러 가기 ───────────────────────────────────────────────────────────
//   home ──(채팅 입력)──▶ going ──(도착: 메시지 전송)──▶ there ──▶ returning ──▶ home
// • going 중에 더 쓴 말은 모아 뒀다가 도착할 때 함께 보낸다
// • there(전하고 노는 중)에 쓴 말은 바로 이어서 보내고 머무는 시간을 늘린다
// • returning 중에 쓰면 되돌아서 다시 간다
// 무대(PetStage)는 phase·walkMs 를 보고 움직이고, 말풍선·놀이 신호를 그대로 그린다.

export type VisitPhase = 'home' | 'going' | 'there' | 'returning';

export type GestureName = 'highFive' | 'kiss' | 'headBump' | 'dance' | 'nuzzle' | 'chat';

export interface Gesture {
  name: GestureName;
  key: number;
}

export interface Bubble {
  id: string;
  text: string;
  key: number;
}

export const WALK_MS = 1600;
export const GESTURE_MS = 2600;
const LINGER_MS = 1400;
const MIN_TURN_MS = 350;
const PARTNER_REPLAY_MAX = 5;

/** 말풍선 표시 시간 — 길이에 비례 */
export function bubbleMs(text: string): number {
  return Math.max(2200, Math.min(5000, 1600 + text.length * 70));
}

const GESTURES: GestureName[] = ['highFive', 'kiss', 'headBump', 'dance', 'nuzzle', 'chat'];

/** 놀이마다 jin 화면의 펫에 실제로 닿는 터치 */
export const GESTURE_TOUCH: Record<GestureName, TouchKind> = {
  highFive: 'pet',
  kiss: 'kiss',
  headBump: 'cheek',
  dance: 'hearts',
  nuzzle: 'pet',
  chat: 'hearts',
};

export const GESTURE_LABEL: Record<GestureName, string> = {
  highFive: '하이파이브',
  kiss: '뽀뽀',
  headBump: '박치기',
  dance: '춤추기',
  nuzzle: '볼 비비기',
  chat: '수다',
};

interface Pending {
  id: string;
  text: string;
}

interface VisitState {
  phase: VisitPhase;
  /** 이번 이동에 걸리는 시간 (되돌아갈 땐 남은 거리만큼) */
  walkMs: number;
  phaseKey: number;
  selfBubble: Bubble | null;
  partnerBubble: Bubble | null;
  gesture: Gesture | null;
  /** jin 펫이 기뻐 폴짝 */
  partnerHop: number;

  say: (text: string) => void;
}

let timers: ReturnType<typeof setTimeout>[] = [];
let phaseStartedAt = 0;
let waiting: Pending[] = []; // 걸어가는 동안 모인 말
let selfQueue: Pending[] = []; // 도착 후 말풍선으로 보여 줄 말
let selfShowing = false;
let playedThisVisit = false;
let gestureUntil = 0;
let lingerTimer: ReturnType<typeof setTimeout> | null = null;
let partnerQueue: Bubble[] = [];
let partnerShowing = false;
let lastGesture: GestureName | null = null;

function later(ms: number, fn: () => void) {
  const t = setTimeout(() => {
    timers = timers.filter(x => x !== t);
    fn();
  }, ms);
  timers.push(t);
  return t;
}

export const useVisitStore = create<VisitState>((set, get) => {
  const setPhase = (phase: VisitPhase, walkMs = get().walkMs) => {
    phaseStartedAt = Date.now();
    set({ phase, walkMs, phaseKey: get().phaseKey + 1 });
  };

  const go = (walkMs: number) => {
    setPhase('going', walkMs);
    const key = get().phaseKey;
    later(walkMs, () => {
      if (get().phaseKey === key) arrive();
    });
  };

  const arrive = () => {
    setPhase('there');
    playedThisVisit = false;
    const batch = waiting;
    waiting = [];
    usePetLink.getState().deliver(batch.map(p => p.id));
    selfQueue.push(...batch);
    pumpSelf();
  };

  const pumpSelf = () => {
    if (selfShowing) return;
    const next = selfQueue.shift();
    if (!next) {
      set({ selfBubble: null });
      afterTalk();
      return;
    }
    selfShowing = true;
    cancelLinger();
    set({ selfBubble: { id: next.id, text: next.text, key: Date.now() } });
    later(bubbleMs(next.text), () => {
      selfShowing = false;
      pumpSelf();
    });
  };

  // 할 말을 다 하면 한바탕 놀고, 더 할 말이 없으면 잠시 있다가 돌아간다
  const afterTalk = () => {
    if (get().phase !== 'there') return;
    if (!playedThisVisit) {
      playedThisVisit = true;
      play();
      return;
    }
    const wait = Math.max(0, gestureUntil - Date.now()) + LINGER_MS;
    cancelLinger();
    lingerTimer = later(wait, () => {
      lingerTimer = null;
      if (get().phase !== 'there' || selfShowing || selfQueue.length) return;
      goHome();
    });
  };

  const play = () => {
    const pool = GESTURES.filter(g => g !== lastGesture);
    const name = pool[Math.floor(Math.random() * pool.length)];
    lastGesture = name;
    gestureUntil = Date.now() + GESTURE_MS;
    set({ gesture: { name, key: Date.now() } });
    // jin 화면의 펫에도 실제로 닿는다 (받은 쪽 애정도 +5, 5분 쿨다운은 상대 펫이 관리)
    usePetLink.getState().sendTouch(GESTURE_TOUCH[name]);
    later(GESTURE_MS, () => {
      set({ gesture: null });
      afterTalk();
    });
  };

  const cancelLinger = () => {
    if (lingerTimer) {
      clearTimeout(lingerTimer);
      timers = timers.filter(x => x !== lingerTimer);
      lingerTimer = null;
    }
  };

  const goHome = () => {
    setPhase('returning', WALK_MS);
    const key = get().phaseKey;
    later(WALK_MS, () => {
      if (get().phaseKey === key) setPhase('home');
    });
  };

  const pumpPartner = () => {
    if (partnerShowing) return;
    const next = partnerQueue.shift();
    if (!next) {
      set({ partnerBubble: null });
      return;
    }
    partnerShowing = true;
    set({ partnerBubble: next, partnerHop: get().partnerHop + 1 });
    later(bubbleMs(next.text), () => {
      partnerShowing = false;
      pumpPartner();
    });
  };

  onPartnerChat(({ entry, late }) => {
    const text = entry.text || (entry.imageUrl ? '🖼️ 그림' : '');
    if (!text) return;
    partnerQueue.push({ id: entry.id, text, key: Date.now() });
    // 오프라인 동안 쌓인 건 최근 몇 개만 다시 말한다
    if (late) partnerQueue = partnerQueue.slice(-PARTNER_REPLAY_MAX);
    pumpPartner();
  });

  return {
    phase: 'home',
    walkMs: WALK_MS,
    phaseKey: 0,
    selfBubble: null,
    partnerBubble: null,
    gesture: null,
    partnerHop: 0,

    say: text => {
      const phase = get().phase;
      const hold = phase !== 'there';
      const id = usePetLink.getState().sendChat(text, hold);
      if (!id) return;
      const item = { id, text: text.trim() };
      switch (phase) {
        case 'home':
          waiting.push(item);
          go(WALK_MS);
          break;
        case 'going':
          waiting.push(item);
          break;
        case 'there':
          // 이어서 보내기 — 이미 sendChat 이 바로 전송했다
          selfQueue.push(item);
          cancelLinger();
          pumpSelf();
          break;
        case 'returning': {
          // 돌아서서 간 만큼만 되돌아간다
          waiting.push(item);
          const back = Math.max(MIN_TURN_MS, Math.min(WALK_MS, Date.now() - phaseStartedAt));
          go(back);
          break;
        }
      }
    },
  };
});

/** 테스트용 — 타이머와 모듈 상태 초기화 */
export function __resetVisitForTest() {
  timers.forEach(clearTimeout);
  timers = [];
  waiting = [];
  selfQueue = [];
  selfShowing = false;
  playedThisVisit = false;
  gestureUntil = 0;
  lingerTimer = null;
  partnerQueue = [];
  partnerShowing = false;
  useVisitStore.setState({
    phase: 'home',
    walkMs: WALK_MS,
    phaseKey: 0,
    selfBubble: null,
    partnerBubble: null,
    gesture: null,
    partnerHop: 0,
  });
}

import { create } from 'zustand';

// ── 크로스 매치 링크 연출 ─────────────────────────────────────────────────────
// 새 크로스 매치(둘의 취향 궁합)가 도착하면
//   summon : 내 펫이 라이브 링크 섹션으로 이동
//   arrive : 상대(jin)의 펫이 데이터로 전송돼 옆에 재조립
//   talk   : 두 펫이 링크로 연결돼 대화하며 크로스 매치를 한 글자씩 작성
//   leave  : 상대 펫이 다시 전송돼 돌아감
// 펫·손님·위젯·토스트가 모두 이 스토어 하나를 보고 움직인다.

export type CrossPhase = 'idle' | 'summon' | 'arrive' | 'talk' | 'leave';
export type Speaker = 'host' | 'guest';

/** 오버레이(대시보드 전체) 좌표 */
export interface Spot {
  x: number;
  y: number;
}

export interface CrossLine {
  who: Speaker;
  text: string;
  key: number;
}

/** 라이브 링크 위젯이 들어 있는 섹션 (GlitchView seed) */
export const LIVE_LINK_SECTION = 5;

/** 손님 펫이 전송돼 도착하기까지 */
export const ARRIVE_MS = 1300;
/** 손님 펫이 떠나기까지 */
export const LEAVE_MS = 1100;
const LINE_MS = 1900;
/** 내 펫이 섹션에 도착하지 못하면(숨김 등) 연출 없이 바로 보여 준다 */
// 펫이 하던 일(청소·패치·장난)을 마치고 오는 시간까지 넉넉히 기다린다
const SUMMON_TIMEOUT_MS = 45_000;
const CHUNK_MAX = 12;
const CHUNKS_MAX = 6;

// host = 후드 캐릭터(ohs), guest = jin 의 몽글이
const OPENING: [Speaker, string][] = [
  ['guest', '@#~♪ 왔어!'],
  ['host', 'handshake ✓'],
];
const CLOSING: [Speaker, string][] = [
  ['host', 'commit ✓'],
  ['guest', '바이~♪'],
];

/** 크로스 매치 문장을 말풍선 한 줄 크기로 자른다 */
export function chunkText(text: string): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    const word = w.length > CHUNK_MAX ? `${w.slice(0, CHUNK_MAX - 1)}…` : w;
    if (!cur) cur = word;
    else if (cur.length + 1 + word.length <= CHUNK_MAX) cur += ` ${word}`;
    else {
      out.push(cur);
      cur = word;
    }
  }
  if (cur) out.push(cur);
  if (out.length > CHUNKS_MAX) {
    const head = out.slice(0, CHUNKS_MAX);
    head[CHUNKS_MAX - 1] = `${head[CHUNKS_MAX - 1]}…`;
    return head;
  }
  return out;
}

interface CrossLinkState {
  phase: CrossPhase;
  /** 연출 회차 — 바뀌면 새 연출 */
  key: number;
  text: string;
  host: Spot | null;
  guest: Spot | null;
  line: CrossLine | null;
  /** 지금까지 작성된 글자 수 */
  shown: number;

  start: (text: string) => void;
  /** 내 펫이 자리를 잡음 → 손님 전송 시작 */
  hostReady: (host: Spot, guest: Spot) => void;
  /** 연출을 건너뛰고 바로 완성본을 보여 준다 */
  abort: () => void;
}

let timers: ReturnType<typeof setTimeout>[] = [];
let typer: ReturnType<typeof setInterval> | null = null;

function clearAll() {
  timers.forEach(clearTimeout);
  timers = [];
  if (typer) clearInterval(typer);
  typer = null;
}

export const useCrossLinkStore = create<CrossLinkState>((set, get) => {
  const at = (ms: number, fn: () => void) => {
    timers.push(setTimeout(fn, ms));
  };
  const finish = () => {
    clearAll();
    set({ phase: 'idle', line: null, host: null, guest: null, shown: get().text.length });
  };

  return {
    phase: 'idle',
    key: 0,
    text: '',
    host: null,
    guest: null,
    line: null,
    shown: 0,

    start: text => {
      // 연출 중에 또 오면 문장만 바꿔 끼운다
      if (get().phase !== 'idle') {
        set({ text });
        return;
      }
      clearAll();
      const key = Date.now();
      set({ phase: 'summon', key, text, host: null, guest: null, line: null, shown: 0 });
      at(SUMMON_TIMEOUT_MS, () => {
        if (get().key === key && get().phase === 'summon') finish();
      });
    },

    hostReady: (host, guest) => {
      if (get().phase !== 'summon') return;
      clearAll();
      set({ phase: 'arrive', host, guest });

      const chunks = chunkText(get().text);
      const script: [Speaker, string][] = [
        ...OPENING,
        // 손님부터 번갈아 크로스 매치를 읊는다
        ...chunks.map((c, i): [Speaker, string] => [i % 2 === 0 ? 'guest' : 'host', c]),
        ...CLOSING,
      ];
      const writeFrom = OPENING.length * LINE_MS;
      const writeMs = Math.max(1, chunks.length) * LINE_MS;

      at(ARRIVE_MS, () => {
        set({ phase: 'talk' });
        script.forEach(([who, text], i) =>
          at(i * LINE_MS, () => set({ line: { who, text, key: Date.now() } })),
        );
        // 대화하는 동안 위젯에 한 글자씩 써 내려간다
        at(writeFrom, () => {
          const t0 = Date.now();
          typer = setInterval(() => {
            const len = get().text.length;
            const n = Math.min(len, Math.ceil(((Date.now() - t0) / writeMs) * len));
            if (n !== get().shown) set({ shown: n });
            if (n >= len && typer) {
              clearInterval(typer);
              typer = null;
            }
          }, 70);
        });
        at(script.length * LINE_MS, () => {
          set({ phase: 'leave', line: null, shown: get().text.length });
          at(LEAVE_MS, finish);
        });
      });
    },

    abort: finish,
  };
});

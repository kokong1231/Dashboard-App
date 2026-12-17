import { create } from 'zustand';
import { MY_WHO, PARTNER_WHO, emitLink, onLinkEvent, useLinkStore } from './useLinkStore';
import { generatePrank, hasPrankKey } from '@/prank/prankApi';
import { fallbackPrank, savePrank } from '@/prank/prankLibrary';
import { onPrankUsage } from '@/prank/prankUsage';
import { PrankPlan, Who, sanitizePlan } from '@/prank/prankTypes';

// ── 펫 장난 연출 ──────────────────────────────────────────────────────────────
// 내 펫 더블 탭 → (out) 작전 구상 → 상대 대시보드로 전송돼 떠남 → 장난 → 돌아와 보고
// 상대가 장난을 치러 오면 → (inc) 상대 펫 도착 → 장난 → 떠남 → 내 펫이 와서 수습
// 펫·방문자·섹션 효과·보고 카드가 모두 이 스토어를 보고 움직인다.
//
// 장난 내용은 Claude 키가 있는 쪽(ohs)이 짓는다. 키가 없는 쪽(jin)은 상대에게 부탁하고,
// 상대가 오프라인이거나 예산을 다 썼으면 보관함(지금까지 Claude 가 지은 장난) + 기본 예비 장난을 쓴다.

export type OutPhase = 'idle' | 'plotting' | 'leaving' | 'away' | 'returning' | 'report';
export type IncPhase = 'idle' | 'arrive' | 'pranking' | 'leave' | 'pranked' | 'fixing';

const ME = MY_WHO as Who;
const PARTNER = PARTNER_WHO as Who;

/** 작전 구상 최소 시간 — 너무 빨리 떠나면 연출이 안 보인다 */
const PLOT_MIN_MS = 1400;
/** 키 없는 쪽이 상대에게 장난을 부탁하고 기다리는 시간 */
const PLAN_WAIT_MS = 32_000;
/** 펫이 하던 일을 마치고 떠나기까지 기다리는 최대 시간 (못 떠나도 장난은 보낸다) */
const LEAVE_FALLBACK_MS = 30_000;
/** 펫이 돌아오는 연출을 끝내지 못해도 넘어가는 시간 */
const STEP_FALLBACK_MS = 5000;
/** 방문자 도착 · 떠남 */
export const VISIT_ARRIVE_MS = 1300;
export const VISIT_LEAVE_MS = 1100;
/** 장난 대사 한 줄 */
const PRANK_LINE_MS = 1500;
/** 상대 대시보드에 머무는 시간 (도착 + 대사 + 떠남) */
const AWAY_MS = VISIT_ARRIVE_MS + PRANK_LINE_MS * 3 + VISIT_LEAVE_MS + 400;
/** 보고 카드가 떠 있는 시간 */
const REPORT_MS = 14_000;
/** 다음 장난까지 쉬는 시간 */
export const PRANK_COOLDOWN_MS = 45_000;
/** 내 펫이 수습하러 오지 못해도(숨김·다른 일) 효과를 저절로 거두기 시작하는 시간 */
const FIX_FALLBACK_MS = 60_000;

interface OutState {
  phase: OutPhase;
  key: number;
  plan: PrankPlan | null;
  /** 상대 펫이 수습을 끝냈다는 신호를 받음 */
  fixed: boolean;
}

interface IncState {
  phase: IncPhase;
  key: number;
  plan: PrankPlan | null;
  /** 방문자(상대 펫)가 지금 하는 말 */
  line: string | null;
  fixMs: number;
}

interface PrankState {
  out: OutState;
  inc: IncState;
  cooldownUntil: number;
  recent: string[];

  /** 더블 탭 — 시작했으면 true, 쉬는 중/진행 중이면 false */
  request: () => boolean;
  /** 내 펫이 떠나는 연출을 마침 */
  departed: () => void;
  /** 내 펫이 돌아오는 연출을 마침 */
  returned: () => void;
  closeReport: () => void;

  /** 내 펫이 장난 친 섹션에 도착해 수습을 시작 → 수습 시간(ms) */
  startFix: () => number;
  /** 수습 끝 */
  fixDone: () => void;
}

const OUT_IDLE: OutState = { phase: 'idle', key: 0, plan: null, fixed: false };
const INC_IDLE: IncState = { phase: 'idle', key: 0, plan: null, line: null, fixMs: 0 };

let outTimers: ReturnType<typeof setTimeout>[] = [];
let incTimers: ReturnType<typeof setTimeout>[] = [];
const clearOut = () => {
  outTimers.forEach(clearTimeout);
  outTimers = [];
};
const clearInc = () => {
  incTimers.forEach(clearTimeout);
  incTimers = [];
};

/** 수습 시간 — 효과가 많을수록 오래 */
/** 수습 시간 — 어지른 만큼 오래 걸린다 (그려 둔 장면은 요소 수에 비례) */
const fixMsOf = (p: PrankPlan) =>
  Math.min(
    10_000,
    4200 + p.effects.length * 1300 + (p.scene ? p.scene.layers.length * 450 + 600 : 0),
  );

const newId = () => `${ME}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`;

export const usePrankStore = create<PrankState>((set, get) => {
  const atOut = (ms: number, fn: () => void) => outTimers.push(setTimeout(fn, ms));
  const atInc = (ms: number, fn: () => void) => incTimers.push(setTimeout(fn, ms));

  const remember = (title: string) =>
    set({ recent: [title, ...get().recent.filter(t => t !== title)].slice(0, 8) });

  // ── 장난 내용 받기 ──────────────────────────────────────────────────────────
  const waiting = new Map<string, (p: PrankPlan | null) => void>();

  /** Claude 를 못 쓸 때 — 보관함의 장난과 기본 예비 장난을 섞어서 */
  const spare = (from: Who, to: Who, id: string) => fallbackPrank(from, to, id, get().recent);

  /** Claude 로 장난 짓기 — 새 장난은 보관함에 쌓고, 실패·예산 초과면 예비 장난 */
  const compose = async (from: Who, to: Who, id: string): Promise<PrankPlan> => {
    if (hasPrankKey) {
      try {
        const r = await generatePrank(from, to, id, get().recent);
        if (r) {
          onPrankUsage(r.usage);
          savePrank(r.plan);
          return r.plan;
        }
      } catch {
        // 네트워크·API 오류 → 예비 장난
      }
    }
    return spare(from, to, id);
  };

  const planFor = async (id: string): Promise<PrankPlan> => {
    if (hasPrankKey) return compose(ME, PARTNER, id);
    // 키가 없으면 상대(키 보유)에게 부탁
    const online = useLinkStore.getState().connected && emitLink('prankRequest', { id });
    if (!online) return spare(ME, PARTNER, id);
    const got = await new Promise<PrankPlan | null>(resolve => {
      waiting.set(id, resolve);
      setTimeout(() => {
        if (waiting.delete(id)) resolve(null);
      }, PLAN_WAIT_MS);
    });
    return got ?? spare(ME, PARTNER, id);
  };

  // ── 당하는 쪽 ───────────────────────────────────────────────────────────────
  const incQueue: PrankPlan[] = [];

  const startIncoming = (plan: PrankPlan) => {
    clearInc();
    const key = Date.now();
    set({ inc: { phase: 'arrive', key, plan, line: null, fixMs: fixMsOf(plan) } });
    remember(plan.title);
    atInc(VISIT_ARRIVE_MS, () => {
      set({ inc: { ...get().inc, phase: 'pranking', line: plan.prankLines[0] ?? null } });
      plan.prankLines
        .slice(1, 3)
        .forEach((l, i) =>
          atInc((i + 1) * PRANK_LINE_MS, () => set({ inc: { ...get().inc, line: l } })),
        );
      atInc(PRANK_LINE_MS * 3, () => {
        set({ inc: { ...get().inc, phase: 'leave', line: null } });
        atInc(VISIT_LEAVE_MS, () => {
          set({ inc: { ...get().inc, phase: 'pranked' } });
          // 내 펫이 끝내 오지 못하면 저절로 수습
          atInc(FIX_FALLBACK_MS, () => {
            if (get().inc.key === key && get().inc.phase === 'pranked') {
              get().startFix();
            }
          });
        });
      });
    });
  };

  const receive = (plan: PrankPlan) => {
    const busy = get().inc.phase !== 'idle';
    if (busy) incQueue.push(plan);
    else startIncoming(plan);
  };

  // ── 링크 이벤트 ─────────────────────────────────────────────────────────────
  onLinkEvent((type, data) => {
    const d = (data ?? {}) as Record<string, unknown>;
    switch (type) {
      case 'prankRequest': {
        // 상대(키 없는 쪽)가 나에게 장난을 치겠다며 내용을 부탁 — 당하는 건 나
        const id = String(d.id ?? '');
        if (!id || !hasPrankKey) return;
        compose(PARTNER, ME, id).then(plan => emitLink('prankPlan', { id, plan }));
        break;
      }
      case 'prankPlan': {
        const id = String(d.id ?? '');
        if (!id || !d.plan) return;
        const plan = sanitizePlan(d.plan as Partial<PrankPlan>, {
          id,
          from: ME,
          to: PARTNER,
          source: (d.plan as PrankPlan).source ?? 'claude',
        });
        // 늦게 도착해 이번엔 못 쓰더라도 보관함엔 쌓는다
        savePrank(plan);
        const resolve = waiting.get(id);
        if (!resolve) return;
        waiting.delete(id);
        resolve(plan);
        break;
      }
      case 'prank': {
        const raw = d.plan as Partial<PrankPlan> | undefined;
        if (!raw?.id) return;
        const plan = sanitizePlan(raw, {
          id: String(raw.id),
          from: PARTNER,
          to: ME,
          source: raw.source ?? 'claude',
        });
        // 상대가 친 새 장난도 내 보관함에 쌓인다
        savePrank(plan);
        receive(plan);
        break;
      }
      case 'prankFixed': {
        const o = get().out;
        if (o.plan && o.plan.id === d.id) set({ out: { ...o, fixed: true } });
        break;
      }
    }
  });

  return {
    out: OUT_IDLE,
    inc: INC_IDLE,
    cooldownUntil: 0,
    recent: [],

    request: () => {
      if (get().out.phase !== 'idle' || Date.now() < get().cooldownUntil) return false;
      clearOut();
      const key = Date.now();
      const id = newId();
      set({ out: { phase: 'plotting', key, plan: null, fixed: false } });
      Promise.all([planFor(id), new Promise(r => setTimeout(r, PLOT_MIN_MS))]).then(([plan]) => {
        if (get().out.key !== key) return;
        remember(plan.title);
        set({ out: { ...get().out, phase: 'leaving', plan } });
        atOut(LEAVE_FALLBACK_MS, () => {
          if (get().out.key === key && get().out.phase === 'leaving') get().departed();
        });
      });
      return true;
    },

    departed: () => {
      const o = get().out;
      if (o.phase !== 'leaving' || !o.plan) return;
      clearOut();
      emitLink('prank', { plan: o.plan });
      set({ out: { ...o, phase: 'away' } });
      atOut(AWAY_MS, () => {
        set({ out: { ...get().out, phase: 'returning' } });
        atOut(STEP_FALLBACK_MS, () => {
          if (get().out.key === o.key && get().out.phase === 'returning') get().returned();
        });
      });
    },

    returned: () => {
      const o = get().out;
      if (o.phase !== 'returning') return;
      clearOut();
      set({ out: { ...o, phase: 'report' }, cooldownUntil: Date.now() + PRANK_COOLDOWN_MS });
      atOut(REPORT_MS, () => get().closeReport());
    },

    closeReport: () => {
      if (get().out.phase !== 'report') return;
      clearOut();
      set({ out: OUT_IDLE });
    },

    startFix: () => {
      const i = get().inc;
      if (i.phase !== 'pranked' && i.phase !== 'leave') return 0;
      clearInc();
      set({ inc: { ...i, phase: 'fixing', line: null } });
      // 내 펫이 수습을 끝내지 못해도 효과는 거둔다
      atInc(i.fixMs + 3000, () => {
        if (get().inc.key === i.key && get().inc.phase === 'fixing') get().fixDone();
      });
      return i.fixMs;
    },

    fixDone: () => {
      const i = get().inc;
      if (i.phase !== 'fixing') return;
      clearInc();
      if (i.plan) emitLink('prankFixed', { id: i.plan.id });
      set({ inc: INC_IDLE });
      const nextPlan = incQueue.shift();
      if (nextPlan) setTimeout(() => startIncoming(nextPlan), 800);
    },
  };
});

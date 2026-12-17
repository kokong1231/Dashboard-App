import AsyncStorage from '@react-native-async-storage/async-storage';
import { localPrank } from './localPranks';
import { PrankPlan, Who, sanitizePlan } from './prankTypes';

// ── 장난 보관함 ──────────────────────────────────────────────────────────────
// Claude 가 새로 지은 장난은 두 앱이 주고받는 순간마다 각자 보관해 둔다.
// (내가 친 장난 · 상대가 친 장난 · 상대 부탁으로 지어 준 장난 모두 링크를 지나가므로 양쪽에 쌓인다)
// 예산을 다 썼거나 오프라인·실패로 Claude 를 못 부르면, 보관함의 장난과 기본 예비 장난을
// 섞어서 다시 쓴다 — 최근에 쓴 것과 오래 안 쓴 것을 가려 되도록 겹치지 않게.

const LIB_KEY = 'prank.library.v1';
/** 보관 개수 상한 — 넘치면 가장 오래 안 쓴 것부터 뺀다 (한 편 ≈ 1KB) */
const LIB_MAX = 300;
/** 보관함에 쓸 만한 장난이 있을 때 기본 예비 장난 대신 고를 확률 */
const LIBRARY_WEIGHT = 0.75;

interface Saved {
  plan: PrankPlan;
  savedAt: number;
  /** 마지막으로 다시 쓴 시각 (0 = 아직 안 씀) */
  usedAt: number;
  uses: number;
}

let cache: Saved[] | null = null;
let loading: Promise<Saved[]> | null = null;
let writing: Promise<void> = Promise.resolve();

const keyOf = (p: Pick<PrankPlan, 'from' | 'to' | 'title' | 'section'>) =>
  `${p.from}>${p.to}|${p.title}|${p.section}`;

async function load(): Promise<Saved[]> {
  if (cache) return cache;
  if (!loading) {
    loading = AsyncStorage.getItem(LIB_KEY)
      .then(raw => (raw ? (JSON.parse(raw) as Saved[]) : []))
      .catch(() => [] as Saved[])
      .then(list => {
        cache = Array.isArray(list) ? list.filter(s => s?.plan?.title) : [];
        return cache;
      });
  }
  return loading;
}

function persist(list: Saved[]) {
  cache = list;
  // 저장은 순서대로 (동시에 두 번 쓰면 앞 것이 덮일 수 있다)
  writing = writing.then(() => AsyncStorage.setItem(LIB_KEY, JSON.stringify(list))).catch(() => {});
}

/** Claude 가 새로 지은 장난을 보관한다 (다시 쓴 장난·기본 예비 장난은 넣지 않는다) */
export async function savePrank(plan: PrankPlan) {
  if (plan.source !== 'claude') return;
  const list = await load();
  const k = keyOf(plan);
  if (list.some(s => keyOf(s.plan) === k)) return;
  const next = [...list, { plan, savedAt: Date.now(), usedAt: 0, uses: 0 }];
  if (next.length > LIB_MAX) {
    // 가장 오래 안 쓴(또는 오래전에 저장된) 것부터 정리
    next.sort((a, b) => Math.max(b.usedAt, b.savedAt) - Math.max(a.usedAt, a.savedAt));
    next.length = LIB_MAX;
  }
  persist(next);
}

/** 보관함 크기 (방향별) */
export async function libraryCount(from?: Who, to?: Who): Promise<number> {
  const list = await load();
  return list.filter(s => (!from || s.plan.from === from) && (!to || s.plan.to === to)).length;
}

/**
 * Claude 를 못 부를 때의 장난 — 보관함(같은 방향: from 이 to 에게 친 장난)과
 * 기본 예비 장난을 섞어 고른다. 최근에 쓴 제목은 피하고, 오래 안 쓴 것을 먼저 꺼낸다.
 */
export async function fallbackPrank(
  from: Who,
  to: Who,
  id: string,
  recent: string[],
): Promise<PrankPlan> {
  const list = await load();
  const avoid = new Set(recent);
  const pool = list
    .filter(s => s.plan.from === from && s.plan.to === to && !avoid.has(s.plan.title))
    .sort((a, b) => a.usedAt - b.usedAt);

  if (pool.length > 0 && Math.random() < LIBRARY_WEIGHT) {
    // 가장 오래 안 쓴 몇 개 중에서 무작위 — 순서가 뻔하지 않게
    const head = pool.slice(0, Math.min(5, pool.length));
    const pickd = head[Math.floor(Math.random() * head.length)];
    const k = keyOf(pickd.plan);
    persist(
      list.map(s => (keyOf(s.plan) === k ? { ...s, usedAt: Date.now(), uses: s.uses + 1 } : s)),
    );
    return sanitizePlan(pickd.plan, { id, from, to, source: 'library' });
  }

  // 기본 예비 장난 — 최근 것과 겹치면 몇 번 다시 뽑는다
  let plan = localPrank(from, to, id);
  for (let i = 0; i < 4 && avoid.has(plan.title); i++) plan = localPrank(from, to, id);
  return plan;
}

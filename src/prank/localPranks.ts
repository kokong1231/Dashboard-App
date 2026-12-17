import { DASH_SECTIONS, PrankEffect, PrankPlan, Who, sanitizePlan } from './prankTypes';

// ── Claude 를 못 쓸 때의 예비 장난 ───────────────────────────────────────────
// 키가 없는 쪽에서 상대가 오프라인이거나, 이번 달 장난 예산을 다 썼을 때 쓴다.
// 효과·대사를 무작위로 섞어 매번 조금씩 다르게 만든다.

const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

const COMBOS: { title: string; effects: Omit<PrankEffect, 'color'>[]; fix: string }[] = [
  {
    title: '거꾸로 대시보드',
    effects: [{ kind: 'flip', text: '', emoji: '' }],
    fix: '다시 뒤집는 중',
  },
  {
    title: '스티커 폭탄',
    effects: [{ kind: 'stickers', text: '', emoji: '🐸🍓⭐👾' }],
    fix: '스티커 떼는 중',
  },
  {
    title: '거울 나라',
    effects: [
      { kind: 'mirror', text: '', emoji: '' },
      { kind: 'graffiti', text: '읽어봐~', emoji: '' },
    ],
    fix: '거울 닦는 중',
  },
  {
    title: '김 서린 창문',
    effects: [{ kind: 'fog', text: '다녀감♡', emoji: '' }],
    fix: '김 닦는 중',
  },
  {
    title: '팝콘 홍수',
    effects: [
      { kind: 'flood', text: '', emoji: '🍿' },
      { kind: 'shake', text: '', emoji: '' },
    ],
    fix: '팝콘 퍼내는 중',
  },
  {
    title: '가짜 긴급 속보',
    effects: [
      { kind: 'banner', text: '속보: 오늘 하루 휴무 확정', emoji: '' },
      { kind: 'tint', text: '', emoji: '' },
    ],
    fix: '오보 정정 중',
  },
  {
    title: '납작 대시보드',
    effects: [
      { kind: 'squish', text: '', emoji: '' },
      { kind: 'stickers', text: '', emoji: '🥞' },
    ],
    fix: '펴는 중',
  },
  {
    title: '삐딱선',
    effects: [
      { kind: 'tilt', text: '', emoji: '' },
      { kind: 'graffiti', text: '삐뚤빼뚤', emoji: '' },
    ],
    fix: '수평 맞추는 중',
  },
];

const COLORS = ['#FF4FA3', '#39FF14', '#FFD23F', '#4FC3FF', '#B26BFF', '#FF8A3D'];

const LINES: Record<Who, { prank: string[]; brag: string[]; victim: string[] }> = {
  ohs: {
    prank: ['sudo prank', 'rm -rf 정상', 'inject…', 'git blame jin', 'exploit ✓', 'hehe.exe'],
    brag: [
      'jin 쪽에 패치 좀 해 줬지 ㅋ',
      'exploit 성공. 흔적은… 남겼어',
      'prank deployed ✓ 반응 기대돼',
    ],
    victim: ['?!?! 내 대시보드', 'hotfix 간다', 'rollback!!', 'git revert…', 'ERR 장난 감지'],
  },
  kj: {
    prank: ['히히♪', '몰래몰래~', '@#~♪', '메롱~', '쉿♪'],
    brag: ['ohs 쪽에 선물 두고 왔지롱♪', '히히 들키기 전에 튀었어~', '장난 대성공 ✧'],
    victim: ['#@!$', '누구야?!', '으앙 내 섹션~', '치워야 해♪', '몽글이 화났어!'],
  },
};

export function localPrank(from: Who, to: Who, id: string): PrankPlan {
  const combo = pick(COMBOS);
  const section = pick(DASH_SECTIONS[to]);
  const L = LINES[from];
  const V = LINES[to];
  const shuffled = <T>(a: T[]) => [...a].sort(() => Math.random() - 0.5);
  return sanitizePlan(
    {
      title: combo.title,
      section: section.id,
      effects: combo.effects.map(e => ({ ...e, color: pick(COLORS) })),
      prankLines: shuffled(L.prank).slice(0, 2),
      brag: pick(L.brag),
      report: `${section.name} 섹션에 '${combo.title}' 장난을 치고 왔다.`,
      victimLines: shuffled(V.victim).slice(0, 3),
      fixAction: combo.fix,
    },
    { id, from, to, source: 'local' },
  );
}

import {
  DASH_SECTIONS,
  PrankEffect,
  PrankPlan,
  SCENE_ENTERS,
  SceneLayer,
  ScenePattern,
  SceneTransform,
  Who,
  sanitizePlan,
} from './prankTypes';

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

// ── 무작위로 조립하는 장면 (오프라인에서도 매번 다른 그림) ───────────────────

const THEMES: {
  title: string;
  emoji: string[];
  words: string[];
  colors: string[];
  fix: string;
}[] = [
  {
    title: '한여름 폭설',
    emoji: ['❄️', '☃️', '🌨️'],
    words: ['폭설 주의보', '눈 치우는 중'],
    colors: ['#BDE0FE', '#FFFFFF', '#5390D9'],
    fix: '눈 치우는 중',
  },
  {
    title: '젤리 침공',
    emoji: ['🍬', '🍭', '🧸'],
    words: ['젤리 점령', '말랑 구역'],
    colors: ['#FF8FAB', '#FFD6E0', '#C77DFF'],
    fix: '젤리 떼는 중',
  },
  {
    title: '외계인 착륙',
    emoji: ['👽', '🛸', '✨'],
    words: ['착륙 허가', '지구 접수'],
    colors: ['#7CFF6B', '#1B1B3A', '#B5FF9E'],
    fix: '돌려보내는 중',
  },
  {
    title: '공룡 산책로',
    emoji: ['🦖', '🦕', '🌿'],
    words: ['공룡 출몰', '쿵쿵 주의'],
    colors: ['#6A994E', '#F2E8CF', '#BC4749'],
    fix: '발자국 닦는 중',
  },
  {
    title: '팝콘 대폭발',
    emoji: ['🍿', '💥', '🌽'],
    words: ['팡팡!', '팝콘 무한리필'],
    colors: ['#FFD23F', '#EE4266', '#FFFFFF'],
    fix: '팝콘 줍는 중',
  },
  {
    title: '유령의 집',
    emoji: ['👻', '🕯️', '🦇'],
    words: ['으스스', '여기 누구 있어?'],
    colors: ['#3C096C', '#E0AAFF', '#10002B'],
    fix: '불 켜는 중',
  },
  {
    title: '버블 목욕탕',
    emoji: ['🫧', '🛁', '🦆'],
    words: ['목욕 중', '거품 주의'],
    colors: ['#A2D2FF', '#FFFFFF', '#CDB4DB'],
    fix: '물 빼는 중',
  },
  {
    title: '해적 보물섬',
    emoji: ['🏴‍☠️', '💰', '🦜'],
    words: ['보물 여기!', 'X 표시'],
    colors: ['#E9C46A', '#264653', '#E76F51'],
    fix: '보물 반납 중',
  },
  {
    title: '꽃가루 알레르기',
    emoji: ['🌼', '🌸', '🤧'],
    words: ['에취!', '꽃가루 경보'],
    colors: ['#FFE066', '#FFB5A7', '#B9FBC0'],
    fix: '먼지 터는 중',
  },
  {
    title: '고양이 점령',
    emoji: ['🐈', '🐾', '🐟'],
    words: ['냥 점령', '츄르 내놔'],
    colors: ['#F4A261', '#FFF1E6', '#2A9D8F'],
    fix: '털 떼는 중',
  },
  {
    title: '우주 정거장',
    emoji: ['🪐', '🚀', '⭐'],
    words: ['무중력 구역', '발사 3초 전'],
    colors: ['#14213D', '#FCA311', '#E5E5E5'],
    fix: '착륙시키는 중',
  },
  {
    title: '포장마차 개업',
    emoji: ['🍢', '🍜', '🏮'],
    words: ['오늘 영업', '어묵 1+1'],
    colors: ['#D00000', '#FFBA08', '#370617'],
    fix: '포장 걷는 중',
  },
];

const PIXEL_ART: { pixels: string[]; palette: string[] }[] = [
  {
    pixels: ['..1111..', '.111111.', '11211211', '11111111', '11111111', '11111111', '1.11.1.1'],
    palette: ['#F8F9FA', '#212529'],
  },
  {
    pixels: ['.11..11.', '11111111', '11111111', '.111111.', '..1111..', '...11...'],
    palette: ['#FF4D6D'],
  },
  {
    pixels: ['1.....1.', '11...11.', '1111111.', '1211211.', '1113111.', '.11111..'],
    palette: ['#F4A261', '#264653', '#E76F51'],
  },
  {
    pixels: ['...11...', '..1111..', '.112211.', '11111111', '...33...', '..3..3..'],
    palette: ['#ADB5BD', '#4CC9F0', '#F72585'],
  },
  {
    pixels: ['..2222..', '.211112.', '21111112', '21311312', '21111112', '.211112.', '..2222..'],
    palette: ['#FFD23F', '#F77F00', '#3D405B'],
  },
];

const TRANSFORMS: Partial<SceneTransform>[] = [
  {},
  { rotate: -8, wobble: 0.4 },
  { scaleX: -1 },
  { scaleY: -1, dim: 0.3 },
  { rotateX: 28, shiftY: 0.05 },
  { rotateY: -30 },
  { skewX: -14, breathe: 0.5 },
  { shake: 0.4, flicker: 0.3 },
  { scaleY: 0.7, shiftY: 0.12 },
];
const PATTERNS: ScenePattern[] = [
  'none',
  'stripes',
  'dots',
  'grid',
  'checker',
  'scanlines',
  'rays',
  'confetti',
];
const FALL_LOOPS: SceneLayer['loop'][] = [
  'fall',
  'float',
  'bubble',
  'drift',
  'orbit',
  'sway',
  'bounce',
  'shimmer',
];
const POP_LOOPS: SceneLayer['loop'][] = [
  'pulse',
  'sway',
  'heartbeat',
  'jitter',
  'rainbow',
  'blink',
  'flip',
  'none',
];
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function layer(p: Partial<SceneLayer>): Partial<SceneLayer> {
  return {
    content: '',
    shape: 'circle',
    pixels: [],
    palette: [],
    x: rnd(0.2, 0.8),
    y: rnd(0.2, 0.8),
    size: 0.15,
    color: '#FFFFFF',
    color2: '#222222',
    opacity: 1,
    rotate: rnd(-12, 12),
    count: 1,
    spread: 0,
    enter: pick(SCENE_ENTERS),
    loop: pick(POP_LOOPS),
    delay: rnd(0, 0.8),
    ...p,
  };
}

function randomScene() {
  const t = pick(THEMES);
  const [c1, c2, c3] = [...t.colors].sort(() => Math.random() - 0.5);
  const layers: Partial<SceneLayer>[] = [
    // 소재를 흩뿌리기
    layer({
      kind: 'emoji',
      content: pick(t.emoji),
      size: rnd(0.07, 0.13),
      count: Math.round(rnd(6, 16)),
      spread: rnd(0.6, 1),
      x: 0.5,
      y: 0.5,
      loop: pick(FALL_LOOPS),
      delay: rnd(0, 0.4),
    }),
    // 큰 주인공
    layer({
      kind: 'emoji',
      content: pick(t.emoji),
      size: rnd(0.25, 0.4),
      x: rnd(0.25, 0.75),
      y: rnd(0.35, 0.65),
      delay: rnd(0.3, 0.6),
    }),
    // 글자 — 팻말·말풍선·테이프·낙서 중 하나
    layer({
      kind: pick(['sign', 'bubble', 'tape', 'text'] as const),
      content: pick(t.words),
      size: rnd(0.18, 0.3),
      color: c1,
      color2: c3,
      y: rnd(0.15, 0.85),
      delay: rnd(0.5, 0.9),
    }),
  ];
  if (Math.random() < 0.6) {
    layers.push(
      layer({
        kind: 'shape',
        shape: pick([
          'ring',
          'burst',
          'star',
          'heart',
          'diamond',
          'cross',
          'triangle',
          'dots',
          'arc',
        ] as const),
        size: rnd(0.1, 0.25),
        color: c2,
        color2: c1,
        count: Math.round(rnd(1, 4)),
        spread: 0.6,
      }),
    );
  }
  if (Math.random() < 0.5) {
    const art = pick(PIXEL_ART);
    layers.push(
      layer({
        kind: 'pixels',
        ...art,
        size: rnd(0.2, 0.32),
        count: Math.random() < 0.3 ? 3 : 1,
        spread: 0.7,
        loop: pick(['bounce', 'float', 'sway', 'jitter']),
      }),
    );
  }
  const pattern = pick(PATTERNS);
  return {
    theme: t,
    scene: {
      transform: pick(TRANSFORMS),
      backdrop: {
        color: c1,
        opacity: pattern === 'none' ? rnd(0, 0.25) : rnd(0.2, 0.45),
        pattern,
        color2: c2,
      },
      layers,
    },
  };
}

export function localPrank(from: Who, to: Who, id: string): PrankPlan {
  const section = pick(DASH_SECTIONS[to]);
  const L = LINES[from];
  const V = LINES[to];
  const shuffled = <T>(a: T[]) => [...a].sort(() => Math.random() - 0.5);
  // 반은 무작위로 조립한 장면, 반은 정해진 효과 조합
  if (Math.random() < 0.6) {
    const { theme, scene } = randomScene();
    return sanitizePlan(
      {
        title: theme.title,
        section: section.id,
        effects: [],
        scene: scene as PrankPlan['scene'],
        prankLines: shuffled(L.prank).slice(0, 2),
        brag: pick(L.brag),
        report: `${section.name} 섹션을 '${theme.title}' 현장으로 꾸며 놓고 왔다.`,
        victimLines: shuffled(V.victim).slice(0, 3),
        fixAction: theme.fix,
      },
      { id, from, to, source: 'local' },
    );
  }
  const combo = pick(COMBOS);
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

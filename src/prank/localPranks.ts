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

const LINES: Record<Who, { prank: string[]; brag: string[]; victim: string[]; fix: string[] }> = {
  ohs: {
    prank: ['sudo prank', 'rm -rf 정상', 'inject…', 'git blame jin', 'exploit ✓', 'hehe.exe'],
    brag: [
      'jin 쪽에 패치 좀 해 줬지 ㅋ',
      'exploit 성공. 흔적은… 남겼어',
      'prank deployed ✓ 반응 기대돼',
    ],
    victim: ['?!?! 내 대시보드', 'hotfix 간다', 'rollback!!', 'git revert…', 'ERR 장난 감지'],
    // 당했을 때 — 노트북으로 해킹하듯 복구
    fix: [
      'git revert 중',
      '롤백하는 중',
      '핫픽스 배포 중',
      '백신 돌리는 중',
      '디버깅하는 중',
      '캐시 비우는 중',
    ],
  },
  kj: {
    prank: ['히히♪', '몰래몰래~', '@#~♪', '메롱~', '쉿♪'],
    brag: ['ohs 쪽에 선물 두고 왔지롱♪', '히히 들키기 전에 튀었어~', '장난 대성공 ✧'],
    victim: ['#@!$', '누구야?!', '으앙 내 섹션~', '치워야 해♪', '몽글이 화났어!'],
    // 당했을 때 — 꽃잎 빗자루·바람·물뿌리개로 자연스럽게 정리
    fix: ['꽃바람 쓰는 중', '물 뿌리는 중', '잎으로 닦는 중', '새싹 심는 중', '꽃잎 쓸어내는 중'],
  },
};

// ── 무작위로 조립하는 장면 (오프라인에서도 매번 다른 그림) ───────────────────

interface Theme {
  title: string;
  emoji: string[];
  words: string[];
  colors: string[];
}

/** 장난치는 펫의 성향대로 — ohs 해커는 IT·해킹·코딩, jin 몽글이는 꽃·식물·자연 */
const THEMES: Record<Who, Theme[]> = {
  ohs: [
    {
      title: '블루스크린 습격',
      emoji: ['💻', '🥶', '⚠️'],
      words: ['치명적 오류', 'PRESS ANY KEY'],
      colors: ['#0A3CC2', '#FFFFFF', '#5DA9FF'],
    },
    {
      title: '버그 대량 방생',
      emoji: ['🐛', '🪲', '🐞'],
      words: ['BUG FOUND', 'bug x99'],
      colors: ['#39FF14', '#0B0F0B', '#C6FF7A'],
    },
    {
      title: '404 섹션 실종',
      emoji: ['🔍', '❓', '🛰️'],
      words: ['404 NOT FOUND', '섹션 어디감?'],
      colors: ['#FF4FA3', '#111111', '#FFFFFF'],
    },
    {
      title: '깃 충돌 현장',
      emoji: ['💥', '🔀', '📄'],
      words: ['<<<<<<< HEAD', 'CONFLICT!'],
      colors: ['#F05133', '#1E1E1E', '#FFD23F'],
    },
    {
      title: '무한 로딩',
      emoji: ['⏳', '🔄', '💤'],
      words: ['Loading 99%', '잠시만요…'],
      colors: ['#4FC3FF', '#0D1B2A', '#E0E1DD'],
    },
    {
      title: '바이러스 팝업',
      emoji: ['🦠', '🎁', '📢'],
      words: ['축하합니다!', '1등 당첨!!'],
      colors: ['#FFD23F', '#D00000', '#FFFFFF'],
    },
    {
      title: '매트릭스 침투',
      emoji: ['🟩', '🕶️', '💊'],
      words: ['wake up jin', 'follow ⌘'],
      colors: ['#00FF41', '#000000', '#008F11'],
    },
    {
      title: '쿠키 폭탄',
      emoji: ['🍪', '🍪', '🧁'],
      words: ['쿠키 허용?', 'Accept All'],
      colors: ['#C68B59', '#FFF3E0', '#5D4037'],
    },
    {
      title: '방화벽 공사',
      emoji: ['🧱', '🔥', '🚧'],
      words: ['FIREWALL', '접근 차단'],
      colors: ['#FF6B35', '#2B2D42', '#FFD166'],
    },
    {
      title: '자동 업데이트',
      emoji: ['⬇️', '🔧', '🤖'],
      words: ['업데이트 중 1/847', '끄지 마세요'],
      colors: ['#3A86FF', '#FFFFFF', '#8338EC'],
    },
    {
      title: '고양이 키보드',
      emoji: ['🐈‍⬛', '⌨️', '🐾'],
      words: ['asdfjkl;;;', 'ㅁㄴㅇㄹ'],
      colors: ['#222222', '#F8F9FA', '#FFB703'],
    },
    {
      title: '레트로 해킹',
      emoji: ['👾', '🕹️', '💾'],
      words: ['ACCESS GRANTED', 'HACKED ;)'],
      colors: ['#B5179E', '#10002B', '#4CC9F0'],
    },
  ],
  kj: [
    {
      title: '덩굴 습격',
      emoji: ['🌿', '🍃', '🌱'],
      words: ['덩굴 점령', '자라는 중~'],
      colors: ['#52B788', '#D8F3DC', '#1B4332'],
    },
    {
      title: '꽃밭 개장',
      emoji: ['🌷', '🌸', '🌼'],
      words: ['꽃밭 OPEN♪', '밟지 마세요'],
      colors: ['#FF8FAB', '#FFF0F3', '#C9184A'],
    },
    {
      title: '민들레 홀씨',
      emoji: ['🌾', '☁️', '✨'],
      words: ['후~ 불어♪', '홀씨 여행'],
      colors: ['#FFFFFF', '#E9EDC9', '#CCD5AE'],
    },
    {
      title: '버섯 마을',
      emoji: ['🍄', '🍄', '🐌'],
      words: ['버섯 마을', '포자 주의~'],
      colors: ['#E63946', '#F1FAEE', '#A8DADC'],
    },
    {
      title: '해바라기 정원',
      emoji: ['🌻', '🐝', '☀️'],
      words: ['해 보는 중♪', '햇빛 충전'],
      colors: ['#FFD60A', '#FFF8E1', '#6A994E'],
    },
    {
      title: '이끼 담요',
      emoji: ['🌱', '🪨', '💧'],
      words: ['포근포근♪', '이끼 이불'],
      colors: ['#6A994E', '#A7C957', '#386641'],
    },
    {
      title: '나비 축제',
      emoji: ['🦋', '🌺', '🌸'],
      words: ['팔랑팔랑♪', '나비 정류장'],
      colors: ['#B8C0FF', '#FFD6FF', '#E7C6FF'],
    },
    {
      title: '단풍 낙엽비',
      emoji: ['🍁', '🍂', '🍃'],
      words: ['가을 왔다♪', '낙엽 쌓임'],
      colors: ['#E76F51', '#F4A261', '#FFE8D6'],
    },
    {
      title: '비 온 뒤 무지개',
      emoji: ['🌈', '☔', '💧'],
      words: ['소나기♪', '무지개 떴다'],
      colors: ['#90E0EF', '#CAF0F8', '#0077B6'],
    },
    {
      title: '선인장 사막',
      emoji: ['🌵', '🏜️', '☀️'],
      words: ['따끔 주의♪', '물 한 방울~'],
      colors: ['#E9C46A', '#F4E3B2', '#2A9D8F'],
    },
    {
      title: '벚꽃 폭풍',
      emoji: ['🌸', '🌸', '💮'],
      words: ['벚꽃 엔딩♪', '봄바람 분다'],
      colors: ['#FFC8DD', '#FFAFCC', '#FFFFFF'],
    },
    {
      title: '숲속 반딧불',
      emoji: ['✨', '🌲', '🌙'],
      words: ['쉿… 반짝♪', '밤의 숲'],
      colors: ['#0B3D2E', '#FFE66D', '#1A535C'],
    },
  ],
};

const PIXEL_ART: Record<Who, { pixels: string[]; palette: string[] }[]> = {
  ohs: [
    // 벌레(버그)
    {
      pixels: [
        '1......1',
        '.1.11.1.',
        '..2222..',
        '1222222.',
        '.232232.',
        '1222222.',
        '..2222..',
        '.1....1.',
      ],
      palette: ['#0B0F0B', '#39FF14', '#000000'],
    },
    // 해골 터미널
    {
      pixels: [
        '11111111',
        '12222221',
        '12322321',
        '12222221',
        '12233221',
        '12222221',
        '11111111',
        '..1111..',
      ],
      palette: ['#1E1E1E', '#00FF41', '#000000'],
    },
    // 플로피 디스크
    {
      pixels: ['1111111.', '1223221.', '12232211', '11111111', '13333331', '13333331', '11111111'],
      palette: ['#3A86FF', '#E0E1DD', '#FFFFFF'],
    },
    // 경고 삼각형
    {
      pixels: ['...11...', '..1221..', '..1221..', '.112211.', '.111111.', '11122111', '11111111'],
      palette: ['#FFD23F', '#111111'],
    },
    // 인베이더
    {
      pixels: ['..1..1..', '.111111.', '11211211', '11111111', '1.1..1.1', '..1..1..'],
      palette: ['#B5179E'],
    },
  ],
  kj: [
    // 꽃
    {
      pixels: ['..1.1...', '.11211..', '..1.1...', '...3....', '.443....', '...3.44.', '...3....'],
      palette: ['#FF8FAB', '#FFD60A', '#52B788', '#95D5B2'],
    },
    // 새싹
    {
      pixels: ['11...11.', '.11.11..', '..121...', '...2....', '...2....', '.33333..'],
      palette: ['#95D5B2', '#52B788', '#9C6644'],
    },
    // 버섯
    {
      pixels: ['..1111..', '.121121.', '11111111', '...33...', '...33...', '..3333..'],
      palette: ['#E63946', '#FFFFFF', '#F1FAEE'],
    },
    // 나뭇잎
    {
      pixels: ['.....11.', '...1121.', '..11211.', '.11211..', '.1211...', '22......'],
      palette: ['#6A994E', '#386641'],
    },
    // 무당벌레
    {
      pixels: ['..2222..', '.112211.', '11121111', '12111121', '11121111', '.111111.'],
      palette: ['#E63946', '#111111'],
    },
  ],
};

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

function randomScene(from: Who) {
  const t = pick(THEMES[from]);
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
    const art = pick(PIXEL_ART[from]);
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
  if (Math.random() < 0.75) {
    const { theme, scene } = randomScene(from);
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
        fixAction: pick(V.fix),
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
      fixAction: pick(V.fix),
    },
    { id, from, to, source: 'local' },
  );
}

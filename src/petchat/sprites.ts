// ── 데스크톱 펫(KJ-JH-Pet src/sprites)의 곰·고양이 픽셀 그대로 ────────────────
// 16×16 ASCII 그리드. '.' 은 투명. 눈 모양 스탬프도 같은 규칙(3×3, 눈 중심 기준).

export type FrameName = 'idle_1' | 'idle_2' | 'happy_1' | 'happy_2' | 'surprised_1';

export interface PetSprite {
  id: 'bear' | 'cat';
  palette: Record<string, string>;
  frames: Record<FrameName, string[]>;
  faceColor: string;
  eyeColor: string;
  /** idle_1 에서 잰 눈 중심 (행, 열) */
  eyes: { left: [number, number]; right: [number, number] };
}

function build(
  id: PetSprite['id'],
  palette: Record<string, string>,
  idle: string[],
  rows: {
    blink: string;
    happyEyes: string;
    happyNoNose: string;
    smile1: string;
    smile2: string;
    wideEyes: string;
    wideNose: string;
  },
): PetSprite {
  const v = { idle2: [...idle], happy1: [...idle], happy2: [...idle], surprised: [...idle] };
  v.idle2[6] = rows.blink;
  v.happy1[6] = rows.happyEyes;
  v.happy1[8] = rows.happyNoNose;
  v.happy1[9] = rows.smile1;
  v.happy2[6] = rows.happyEyes;
  v.happy2[8] = rows.happyNoNose;
  v.happy2[9] = rows.smile2;
  v.surprised[6] = rows.wideEyes;
  v.surprised[7] = rows.wideEyes;
  v.surprised[8] = rows.wideNose;
  v.surprised[9] = rows.wideNose;
  return {
    id,
    palette,
    frames: {
      idle_1: idle,
      idle_2: v.idle2,
      happy_1: v.happy1,
      happy_2: v.happy2,
      surprised_1: v.surprised,
    },
    faceColor: palette.f,
    eyeColor: palette.e,
    eyes: { left: [6, 4], right: [6, 11] },
  };
}

export const BEAR = build(
  'bear',
  {
    B: '#3E2410',
    b: '#8E5A2E',
    f: '#F1D0A4',
    e: '#111111',
    n: '#2A1E14',
    p: '#F5A9A9',
    w: '#FFFFFF',
  },
  [
    '..BBBB....BBBB..',
    '.BbbbB....BbbbB.',
    '.BbbbbbbbbbbbbB.',
    'BbbbbbbbbbbbbbbB',
    'BbffffffffffffbB',
    'BbffffffffffffbB',
    'BbffeffffffeffbB',
    'BbfpffffffffpfbB',
    'BbffffnnnnffffbB',
    'BbfffffnnfffffbB',
    'BbffffffffffffbB',
    '.BbbbbbbbbbbbbB.',
    '..BBbbbbbbbbBB..',
    '....BBBBBBBB....',
    '................',
    '................',
  ],
  {
    blink: 'BbffffffffffffbB',
    happyEyes: 'BbffffffffffffbB',
    happyNoNose: 'BbffffffffffffbB',
    smile1: 'BbfffnnnnnnfffbB',
    smile2: 'BbffnnnnnnnnffbB',
    wideEyes: 'BbfeeffffffeefbB',
    wideNose: 'BbffffffnnffffbB',
  },
);

export const CAT = build(
  'cat',
  {
    C: '#2B2B2B',
    c: '#B8B8B8',
    f: '#FFFFFF',
    e: '#111111',
    n: '#E87A9B',
    p: '#F5A9A9',
    s: '#8A8A8A',
    w: '#FFFFFF',
  },
  [
    '..CCC......CCC..',
    '.CcccC....CcccC.',
    '.CccccCCCCccccC.',
    'CccccccccccccccC',
    'CcffffffffffffcC',
    'CcffffffffffffcC',
    'CcffeffffffeffcC',
    'CcfpffffffffpfcC',
    'CcfffffnnfffffcC',
    'CcffffffffffffcC',
    'CcffffffffffffcC',
    '.CcccccccccccccC',
    '..CCccccccccCC..',
    '....CCCCCCCC....',
    '................',
    '................',
  ],
  {
    blink: 'CcffffffffffffcC',
    happyEyes: 'CcffffffffffffcC',
    happyNoNose: 'CcffffffffffffcC',
    smile1: 'CcfffnnnnnnfffcC',
    smile2: 'CcffnnnnnnnnffcC',
    wideEyes: 'CcfeeffffffeefcC',
    wideNose: 'CcffffffnnffffcC',
  },
);

// ── 눈 모양 (데스크톱 sprites/eyes.ts) ─────────────────────────────────────────

export type EyeShape =
  | 'happy'
  | 'sleepy'
  | 'star'
  | 'heart'
  | 'dizzy'
  | 'squeeze'
  | 'wide'
  | 'sparkle';

const GOLD = '#F2B600';
const PINK = '#E0245E';
const GLINT = '#FFFFFF';

const STAMPS: Record<EyeShape, { rows: [string, string, string]; color: string | null }> = {
  happy: { rows: ['.X.', 'X.X', '...'], color: null },
  sleepy: { rows: ['...', 'XXX', '...'], color: null },
  star: { rows: ['.X.', 'XoX', '.X.'], color: GOLD },
  heart: { rows: ['X.X', 'XXX', '.X.'], color: PINK },
  dizzy: { rows: ['X.X', '.X.', 'X.X'], color: null },
  squeeze: { rows: ['X..', '.X.', 'X..'], color: null },
  wide: { rows: ['XXX', 'X.X', 'XXX'], color: null },
  sparkle: { rows: ['.X.', 'XoX', '.X.'], color: null },
};

export interface Cell {
  x: number;
  y: number;
  w: number;
  color: string;
}

/** 프레임을 가로 연속 구간(run)으로 — 그릴 사각형 수를 줄인다 */
export function frameCells(sprite: PetSprite, frame: FrameName, eyes: EyeShape | null): Cell[] {
  const rows = sprite.frames[frame];
  const grid: (string | null)[][] = rows.map(r =>
    Array.from(r).map(ch => (ch === '.' ? null : sprite.palette[ch] ?? null)),
  );
  if (eyes) {
    // 원래 눈을 얼굴색으로 지우고 스탬프를 찍는다
    for (const row of grid) {
      for (let c = 0; c < row.length; c++)
        if (row[c] === sprite.eyeColor) row[c] = sprite.faceColor;
    }
    const stamp = STAMPS[eyes];
    const sides: [[number, number], boolean][] = [
      [sprite.eyes.left, false],
      [sprite.eyes.right, true],
    ];
    for (const [[r0, c0], isRight] of sides) {
      const mirror = isRight && eyes === 'squeeze';
      for (let dr = 0; dr < 3; dr++) {
        for (let dc = 0; dc < 3; dc++) {
          const ch = stamp.rows[dr][mirror ? 2 - dc : dc];
          if (ch === '.') continue;
          const rr = r0 - 1 + dr;
          const cc = c0 - 1 + dc;
          if (grid[rr] && cc >= 0 && cc < grid[rr].length) {
            grid[rr][cc] = ch === 'o' ? GLINT : stamp.color ?? sprite.eyeColor;
          }
        }
      }
    }
  }
  const cells: Cell[] = [];
  grid.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const color = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === color) end++;
      if (color) cells.push({ x, y, w: end - x, color });
      x = end;
    }
  });
  return cells;
}

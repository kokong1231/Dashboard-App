// ── 계절·날씨에 따라 내리는 것 ───────────────────────────────────────────────
// 겨울엔 눈, 봄엔 꽃잎, 여름엔 초록 잎, 가을엔 낙엽이 늘 내리고,
// 실제 날씨가 비일 때만 비가 내린다. (실제로 눈이 오면 계절과 상관없이 눈)

export type FallKind = 'snow' | 'rain' | 'petal' | 'leaf' | 'green';

/** WMO 날씨 코드 — 이슬비·비·소나기·뇌우 */
export function isRainCode(code: number | undefined): boolean {
  if (code == null) return false;
  return (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
}

/** WMO 날씨 코드 — 눈·싸락눈·눈 소나기 */
export function isSnowCode(code: number | undefined): boolean {
  if (code == null) return false;
  return (code >= 71 && code <= 77) || code === 85 || code === 86;
}

/** month: 0(1월)~11(12월) */
export function seasonKind(month: number): FallKind {
  if (month === 11 || month <= 1) return 'snow';
  if (month <= 4) return 'petal';
  if (month <= 7) return 'green';
  return 'leaf';
}

export function fallKindOf(code: number | undefined, month: number): FallKind {
  if (isRainCode(code)) return 'rain';
  if (isSnowCode(code)) return 'snow';
  return seasonKind(month);
}

export const FALL_COLORS: Record<FallKind, string[]> = {
  snow: ['#FFFFFF', '#EEF6FF', '#DCEBFF'],
  rain: ['#8FC7FF', '#A9D4FF', '#7FB6F5'],
  petal: ['#FFB7C5', '#FFC0D8', '#FF99BB', '#F4A7D3', '#FFD1DC', '#FBE3EA'],
  leaf: ['#E0822B', '#C8452C', '#E8B23C', '#B5651D', '#D9602B', '#F0C75E'],
  green: ['#7CC96B', '#58B368', '#A5DB7A', '#3F9E5A', '#8FD694'],
};

/** 시드 고정 난수 — 섹션마다 늘 같은 배치가 나오게 */
export function seeded(seed: number) {
  let s = (seed * 9301 + 49297) % 233280;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

export type Radii = [number, number, number, number]; // TL, TR, BR, BL

/** 꽃잎·나뭇잎 하나 — 폭보다 조금 길고 모서리 둥글기가 비대칭 */
export function petalShape(r: () => number, base: number) {
  const size = base + r() * 3;
  const len = size * (1.3 + r() * 0.5);
  const big = () => size * (0.55 + r() * 0.35);
  const small = () => size * (0.1 + r() * 0.2);
  return { size, len, radii: [small(), big(), small(), big()] as Radii };
}

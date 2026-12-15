import { Platform } from 'react-native';

export const COLORS = {
  background: '#000000',
  backgroundAlt: '#050505',
  green: '#00ff41',
  greenBright: '#39ff14',
  greenDim: '#00aa2b',
  greenFaint: '#003b0e',
  greenGlow: 'rgba(0, 255, 65, 0.15)',
  borderDim: 'rgba(0, 255, 65, 0.18)',
  border: 'rgba(0, 255, 65, 0.32)',
  borderBright: 'rgba(0, 255, 65, 0.8)',
  amber: '#ffb000',
  amberDim: '#cc8800',
  red: '#ff3333',
  cyan: '#00ffff',
  white: '#ccffcc',
  glyph: '#d8ffe4',
  panel: 'rgba(0, 5, 2, 0.92)',
  scanline: 'rgba(0, 0, 0, 0.15)',
};

export const FONTS = {
  // Android: 번들된 D2Coding (android/app/src/main/assets/fonts, SIL OFL 1.1) — 한글까지 고정폭.
  // iOS는 아직 폰트를 번들하지 않아 시스템 고정폭을 쓴다.
  mono: Platform.select({ android: 'D2Coding', ios: 'Courier New', default: 'monospace' }),
  sizes: {
    xs: 13,
    sm: 16,
    md: 19,
    lg: 23,
    xl: 31,
    xxl: 42,
  },
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
};

export const GLOW = {
  shadowColor: '#00ff41',
  shadowOffset: { width: 0, height: 0 },
  shadowOpacity: 0.6,
  shadowRadius: 8,
  elevation: 8,
};

export const GLOW_DIM = {
  shadowColor: '#00ff41',
  shadowOffset: { width: 0, height: 0 },
  shadowOpacity: 0.25,
  shadowRadius: 4,
  elevation: 4,
};

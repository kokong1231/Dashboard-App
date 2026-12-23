import { makeMutable } from 'react-native-reanimated';

// ── 청소 중인 빗자루 위치 ────────────────────────────────────────────────────
// 몽글이가 쓰는 동안 빗자루 끝의 화면(window) x 좌표를 UI 스레드로 흘려 보내,
// 꽃잎 더미가 빗자루가 지나간 자리부터 하나씩 쓸려 날아가게 한다.

/** 지금 청소 중인 섹션 (-1 = 청소 안 함) */
export const broomSection = makeMutable(-1);
/** 빗자루 끝의 window x */
export const broomX = makeMutable(-9999);
/** 쓸어 가는 방향 (1 오른쪽, -1 왼쪽) */
export const broomDir = makeMutable(1);
/** 쓸리는 방식 (0 = 빗자루에 쓸려 날아감, 1 = 굴리는 눈덩이에 뭉쳐 들어감) */
export const broomMode = makeMutable(0);

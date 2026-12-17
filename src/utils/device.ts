import { Dimensions } from 'react-native';
import { PHONE_MAX_SHORT_SIDE } from '@/petchat/config';

/**
 * 폰이면 대시보드 대신 펫 채팅 화면을 띄운다. 회전과 무관하게 화면의 짧은 변(dp)으로 가른다.
 * 네이티브(MainActivity)도 같은 기준(smallestScreenWidthDp < 600)으로 세로 고정한다.
 */
export function isPhone(): boolean {
  const { width, height } = Dimensions.get('screen');
  return Math.min(width, height) < PHONE_MAX_SHORT_SIDE;
}

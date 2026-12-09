import { go } from '../ui';

export const RELIC_TAB_KEY = 'muffin-trade:relic:tab';

/** 홈의 '오늘의 유물 보러 가기': 마지막에 보던 탭(찾기·거래소)과 상관없이 '오늘의 유물' 탭으로 */
export function openRelicDraw() {
  localStorage.setItem(RELIC_TAB_KEY, 'draw');
  go('relic');
}

import { create } from 'zustand';
import { LIVE_LINK_SECTION } from '@/store/useCrossLinkStore';
import { blockSection, markVisited } from '@/utils/sectionRects';

interface VillageStore {
  /** 마을 전체 화면 */
  full: boolean;
  /** 마을 탭이 선택돼 있는지 */
  visible: boolean;
  setFull: (full: boolean) => void;
  setVisible: (visible: boolean) => void;
}

export const useVillageStore = create<VillageStore>((set, get) => ({
  full: false,
  visible: false,
  setFull: full => set({ full }),
  setVisible: visible => {
    // 가려진 동안엔 펫이 못 들렀다 — 돌아오자마자 위험 신호가 뜨지 않게 방금 들른 것으로 친다
    if (get().visible && !visible) markVisited(LIVE_LINK_SECTION);
    // 구독자들이 다시 그리기 전에 칸부터 가린다
    blockSection(LIVE_LINK_SECTION, visible);
    set({ visible });
  },
}));

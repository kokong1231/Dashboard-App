import { create } from 'zustand';
import { LIVE_LINK_SECTION } from '@/store/useCrossLinkStore';
import { blockSection } from '@/utils/sectionRects';

interface VillageStore {
  /** 마을 전체 화면 */
  full: boolean;
  /** 마을 탭이 선택돼 있는지 */
  visible: boolean;
  setFull: (full: boolean) => void;
  setVisible: (visible: boolean) => void;
}

export const useVillageStore = create<VillageStore>(set => ({
  full: false,
  visible: false,
  setFull: full => set({ full }),
  setVisible: visible => {
    // 구독자들이 다시 그리기 전에 칸부터 가린다
    blockSection(LIVE_LINK_SECTION, visible);
    set({ visible });
  },
}));

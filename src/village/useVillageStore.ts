import { create } from 'zustand';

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
  setVisible: visible => set({ visible }),
}));

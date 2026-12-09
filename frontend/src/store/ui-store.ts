import { create } from 'zustand';

/**
 * Client-only UI state. Server data stays in TanStack Query; do not copy it here.
 */
type UiState = {
  mobileNavigationOpen: boolean;
  setMobileNavigationOpen: (open: boolean) => void;
};

export const useUiStore = create<UiState>()((set) => ({
  mobileNavigationOpen: false,
  setMobileNavigationOpen: (open) => set({ mobileNavigationOpen: open }),
}));

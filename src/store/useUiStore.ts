import { create } from 'zustand';
import type { SymbolName, Timeframe } from '../types';

interface UiState {
  drawerOpen: boolean;
  demoBalanceSyncReady: boolean;
  chartSymbol: SymbolName;
  timeframe: Timeframe;
  toast: { id: number; message: string } | null;
  setDrawer: (open: boolean) => void;
  setDemoBalanceSyncReady: (ready: boolean) => void;
  setChartSymbol: (s: SymbolName) => void;
  setTimeframe: (t: Timeframe) => void;
  showToast: (message: string) => void;
  clearToast: (id: number) => void;
}

let nextToastId = 0;

export const useUiStore = create<UiState>((set) => ({
  drawerOpen: false,
  demoBalanceSyncReady: false,
  chartSymbol: 'EURUSD',
  timeframe: 'M5',
  toast: null,
  setDrawer: (drawerOpen) => set({ drawerOpen }),
  setDemoBalanceSyncReady: (demoBalanceSyncReady) => set({ demoBalanceSyncReady }),
  setChartSymbol: (chartSymbol) => set({ chartSymbol }),
  setTimeframe: (timeframe) => set({ timeframe }),
  showToast: (message) => set({ toast: { id: ++nextToastId, message } }),
  clearToast: (id) => set((state) => state.toast?.id === id ? { toast: null } : state),
}));

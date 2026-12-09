import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { AccountState, PendingType, Side, SymbolName } from '../types';
import { SYMBOLS, upgradeWatchlist } from '../utils/instruments';
import * as engine from './engine';
import { useMarketStore } from './useMarketStore';

interface Settings {
  dark: boolean;
  advancedQuotes: boolean;
  watchlist: SymbolName[];
}

interface Actions {
  openMarket: (req: engine.OrderRequest & { side: Side }) => string | null;
  placePending: (req: engine.OrderRequest & { type: PendingType; price: number }) => string | null;
  closePosition: (id: number) => string | null;
  modifyPosition: (id: number, sl?: number, tp?: number) => string | null;
  cancelOrder: (id: number) => void;
  onTick: () => void;
  connected: () => void;
  markMessagesRead: () => void;
  toggleDark: () => void;
  toggleAdvanced: () => void;
  toggleSymbol: (s: SymbolName) => void;
  moveSymbol: (s: SymbolName, delta: -1 | 1) => void;
  resetAccount: () => void;
}

export type TradingStore = AccountState & Settings & Actions;

export const useTradingStore = create<TradingStore>()(
  persist(
    (set, get) => {
      const quotes = () => useMarketStore.getState().quotes;
      const apply = (result: engine.Result) => {
        if (!result.ok) return result.error;
        set(result.state);
        return null;
      };
      return {
        ...engine.initialAccount(Date.now()),
        dark: false,
        advancedQuotes: true,
        watchlist: SYMBOLS,

        openMarket: (req) => apply(engine.openMarket(get(), quotes(), req, Date.now())),
        placePending: (req) => apply(engine.placePending(get(), quotes(), req, Date.now())),
        closePosition: (id) => apply(engine.closePosition(get(), quotes(), id, Date.now())),
        modifyPosition: (id, sl, tp) => apply(engine.modifyPosition(get(), quotes(), id, sl, tp, Date.now())),
        cancelOrder: (id) => set(engine.cancelOrder(get(), id, Date.now())),
        onTick: () => {
          const state = get();
          const next = engine.processTick(state, quotes(), Date.now());
          // Only write (and persist) when something actually happened.
          if (next !== state) set(next);
        },
        connected: () => set(engine.addJournal(get(), Date.now(), 'Network', 'connected to PipLab-Demo (simulated)')),
        markMessagesRead: () => {
          if (get().messages.some((m) => !m.read)) set({ messages: get().messages.map((m) => ({ ...m, read: true })) });
        },
        toggleDark: () => set({ dark: !get().dark }),
        toggleAdvanced: () => set({ advancedQuotes: !get().advancedQuotes }),
        toggleSymbol: (s) => {
          const list = get().watchlist;
          set({ watchlist: list.includes(s) ? list.filter((x) => x !== s) : [...list, s] });
        },
        moveSymbol: (s, delta) => {
          const list = [...get().watchlist];
          const from = list.indexOf(s);
          const to = from + delta;
          if (from < 0 || to < 0 || to >= list.length) return;
          [list[from], list[to]] = [list[to], list[from]];
          set({ watchlist: list });
        },
        resetAccount: () => set(engine.initialAccount(Date.now())),
      };
    },
    {
      name: 'piplab-account-v1',
      storage: createJSONStorage(() => AsyncStorage),
      version: 2,
      migrate: (persistedState, version) => {
        const persisted = persistedState as Partial<TradingStore>;
        if (version >= 2) return persisted as TradingStore;
        return { ...persisted, watchlist: upgradeWatchlist(persisted.watchlist) } as TradingStore;
      },
    },
  ),
);

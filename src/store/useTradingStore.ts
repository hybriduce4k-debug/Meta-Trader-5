import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { AccountState, Side, SymbolName } from '../types';
import { SYMBOLS, upgradeWatchlist } from '../utils/instruments';
import { schedulePriceAlertNotification } from '../utils/localNotifications';
import * as engine from './engine';
import { useMarketStore } from './useMarketStore';
import { useUiStore } from './useUiStore';

interface Settings {
  dark: boolean;
  advancedQuotes: boolean;
  localNotifications: boolean;
  watchlist: SymbolName[];
}

interface Actions {
  openMarket: (req: engine.OrderRequest & { side: Side }) => string | null;
  placePending: (req: engine.PendingOrderRequest) => string | null;
  modifyPendingOrder: (id: number, req: Omit<engine.PendingOrderRequest, 'symbol'>) => string | null;
  createPriceAlert: (req: engine.PriceAlertRequest) => string | null;
  removePriceAlert: (id: number) => void;
  closePosition: (id: number) => string | null;
  modifyPosition: (id: number, sl?: number, tp?: number) => string | null;
  cancelOrder: (id: number) => void;
  onTick: () => void;
  connected: () => void;
  markMessagesRead: () => void;
  toggleDark: () => void;
  toggleAdvanced: () => void;
  setLocalNotifications: (enabled: boolean) => void;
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
        localNotifications: false,
        watchlist: SYMBOLS,

        openMarket: (req) => apply(engine.openMarket(get(), quotes(), req, Date.now())),
        placePending: (req) => apply(engine.placePending(get(), quotes(), req, Date.now())),
        modifyPendingOrder: (id, req) => apply(engine.modifyPendingOrder(get(), quotes(), id, req, Date.now())),
        createPriceAlert: (req) => apply(engine.createPriceAlert(get(), quotes(), req, Date.now())),
        removePriceAlert: (id) => set(engine.removePriceAlert(get(), id)),
        closePosition: (id) => apply(engine.closePosition(get(), quotes(), id, Date.now())),
        modifyPosition: (id, sl, tp) => apply(engine.modifyPosition(get(), quotes(), id, sl, tp, Date.now())),
        cancelOrder: (id) => set(engine.cancelOrder(get(), id, Date.now())),
        onTick: () => {
          const state = get();
          const now = Date.now();
          const marketQuotes = quotes();
          const next = engine.processTick(state, marketQuotes, now);
          const withAlerts = engine.processPriceAlerts(next, marketQuotes, now);
          // Only write (and persist) when something actually happened.
          if (withAlerts !== state) set(withAlerts);
          if (state.localNotifications) {
            const newMessages = withAlerts.messages.filter((message) => !state.messages.some((previous) => previous.id === message.id));
            for (const message of newMessages) {
              void schedulePriceAlertNotification(message).catch((error: unknown) => {
                const detail = error instanceof Error ? error.message : String(error);
                useUiStore.getState().showToast(`Local notification failed: ${detail}`);
              });
            }
          }
        },
        connected: () => set(engine.addJournal(get(), Date.now(), 'Network', 'connected to PipLab-Demo (simulated)')),
        markMessagesRead: () => {
          if (get().messages.some((m) => !m.read)) set({ messages: get().messages.map((m) => ({ ...m, read: true })) });
        },
        toggleDark: () => set({ dark: !get().dark }),
        toggleAdvanced: () => set({ advancedQuotes: !get().advancedQuotes }),
        setLocalNotifications: (localNotifications) => set({ localNotifications }),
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
      version: 3,
      migrate: (persistedState, version) => {
        const persisted = persistedState as Partial<TradingStore>;
        return {
          ...persisted,
          watchlist: version < 2 ? upgradeWatchlist(persisted.watchlist) : persisted.watchlist ?? SYMBOLS,
          alerts: persisted.alerts ?? [],
        } as TradingStore;
      },
    },
  ),
);

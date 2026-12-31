import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { AccountState, PendingType, Side, SymbolName } from '../types';
import { INITIAL_DEPOSIT, INSTRUMENTS, SYMBOLS, upgradeWatchlist } from '../utils/instruments';
import { round } from '../utils/math';
import * as engine from './engine';
import type { BotControl, BotDirection } from './botControl';
import { DEFAULT_BOT_CONTROL } from './botControl';
import {
  DEMO_BOT_CONFIG,
  getDemoBotSettlementProfitUsd,
  getDemoBotSettlementPrice,
  normalizeDemoBotDuration,
} from './demoBot';
import { useMarketStore } from './useMarketStore';

export type MarketDataMode = 'simulated' | 'mt5';

interface Settings {
  demoStartingBalance: number;
  dark: boolean;
  advancedQuotes: boolean;
  marketDataMode: MarketDataMode;
  demoBotEnabled: boolean;
  demoBotControlConnected: boolean;
  demoBotSymbol: SymbolName;
  demoBotLots: number;
  demoBotMaxPositions: number;
  demoBotDirection: BotDirection;
  demoBotRestartId: number;
  demoBotDurationSeconds: number;
  demoBotTradesCompleted: number;
  demoBotRiskDay: string;
  demoBotDayStartBalance: number;
  demoBotStoppedToday: boolean;
  balanceUpdatedAt: number;
  tradexLogin: string | null;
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
  setMarketDataMode: (mode: MarketDataMode) => void;
  setDemoBotEnabled: (enabled: boolean) => void;
  applyDemoBotControl: (control: BotControl) => void;
  setDemoBotControlConnected: (connected: boolean) => void;
  setDemoBotDurationSeconds: (seconds: number) => void;
  setDemoBotRiskState: (day: string, startBalance: number, stopped: boolean) => void;
  settleDemoBotPosition: (id: number) => string | null;
  settleDemoBotPositionAtMarket: (id: number) => string | null;
  setStartingBalance: (balance: number) => string | null;
  restoreBalanceFromTradex: (balance: number, updatedAt: number) => void;
  setTradexLogin: (login: string) => void;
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
        const balanceUpdatedAt = result.state.balance !== get().balance ? Date.now() : get().balanceUpdatedAt;
        set({ ...result.state, balanceUpdatedAt });
        return null;
      };
      const liveQuoteError = (symbol: SymbolName) => {
        if (get().marketDataMode !== 'mt5') return null;
        const market = useMarketStore.getState();
        if (market.feedStatus !== 'connected') return 'MT5 live prices are not connected.';
        if (!market.availableSymbols.includes(symbol)) return `${symbol} is not available from the connected MT5 terminal.`;
        if (get().positions.some((position) => !market.availableSymbols.includes(position.symbol))) {
          return 'An open position has no MT5 quote. Switch to simulated prices to manage it.';
        }
        if (get().orders.some((order) => !market.availableSymbols.includes(order.symbol))) {
          return 'A pending order has no MT5 quote. Cancel it or switch to simulated prices.';
        }
        return null;
      };
      return {
        ...engine.initialAccount(Date.now()),
        demoStartingBalance: INITIAL_DEPOSIT,
        dark: false,
        advancedQuotes: true,
        marketDataMode: 'mt5',
        demoBotEnabled: false,
        demoBotControlConnected: false,
        demoBotSymbol: DEFAULT_BOT_CONTROL.symbol,
        demoBotLots: DEFAULT_BOT_CONTROL.lots,
        demoBotMaxPositions: DEFAULT_BOT_CONTROL.maxPositions,
        demoBotDirection: DEFAULT_BOT_CONTROL.direction,
        demoBotRestartId: 0,
        demoBotDurationSeconds: DEMO_BOT_CONFIG.defaultDurationSeconds,
        demoBotTradesCompleted: 0,
        demoBotRiskDay: '',
        demoBotDayStartBalance: INITIAL_DEPOSIT,
        demoBotStoppedToday: false,
        balanceUpdatedAt: 0,
        tradexLogin: null,
        watchlist: SYMBOLS,

        openMarket: (req) => {
          const error = liveQuoteError(req.symbol);
          return error ?? apply(engine.openMarket(get(), quotes(), req, Date.now()));
        },
        placePending: (req) => {
          const error = liveQuoteError(req.symbol);
          return error ?? apply(engine.placePending(get(), quotes(), req, Date.now()));
        },
        closePosition: (id) => {
          const position = get().positions.find((item) => item.id === id);
          if (position?.demoBot) {
            return 'Synthetic bot positions settle automatically';
          }
          if (position) {
            const error = liveQuoteError(position.symbol);
            if (error) return error;
          }
          return apply(engine.closePosition(get(), quotes(), id, Date.now()));
        },
        modifyPosition: (id, sl, tp) => {
          const position = get().positions.find((item) => item.id === id);
          if (position?.demoBot) {
            return 'Synthetic bot positions cannot be modified';
          }
          if (position) {
            const error = liveQuoteError(position.symbol);
            if (error) return error;
          }
          return apply(engine.modifyPosition(get(), quotes(), id, sl, tp, Date.now()));
        },
        cancelOrder: (id) => set(engine.cancelOrder(get(), id, Date.now())),
        onTick: () => {
          const state = get();
          const market = useMarketStore.getState();
          if (state.marketDataMode === 'mt5'
            && (state.positions.some((position) => !market.availableSymbols.includes(position.symbol))
              || state.orders.some((order) => !market.availableSymbols.includes(order.symbol)))) return;
          const next = engine.processTick(state, quotes(), Date.now());
          // Only write (and persist) when something actually happened.
          if (next !== state) {
            set({
              ...next,
              balanceUpdatedAt: next.balance !== state.balance ? Date.now() : state.balanceUpdatedAt,
            });
          }
        },
        connected: () => set(engine.addJournal(get(), Date.now(), 'Network', 'connected to PipLab-Demo (simulated)')),
        markMessagesRead: () => {
          if (get().messages.some((m) => !m.read)) set({ messages: get().messages.map((m) => ({ ...m, read: true })) });
        },
        toggleDark: () => set({ dark: !get().dark }),
        toggleAdvanced: () => set({ advancedQuotes: !get().advancedQuotes }),
        setMarketDataMode: (marketDataMode) => set({ marketDataMode }),
        setDemoBotEnabled: (demoBotEnabled) => set({ demoBotEnabled }),
        applyDemoBotControl: (control) => set({
          demoBotEnabled: control.enabled,
          demoBotControlConnected: true,
          demoBotSymbol: control.symbol,
          demoBotLots: control.lots,
          demoBotMaxPositions: control.maxPositions,
          demoBotDirection: control.direction,
          demoBotDurationSeconds: normalizeDemoBotDuration(control.durationSeconds),
          demoBotRestartId: control.restartId,
        }),
        setDemoBotControlConnected: (demoBotControlConnected) => set({ demoBotControlConnected }),
        setDemoBotDurationSeconds: (seconds) => set({ demoBotDurationSeconds: normalizeDemoBotDuration(seconds) }),
        setDemoBotRiskState: (demoBotRiskDay, demoBotDayStartBalance, demoBotStoppedToday) => {
          if (!Number.isFinite(demoBotDayStartBalance) || demoBotDayStartBalance < 0) return;
          set({ demoBotRiskDay, demoBotDayStartBalance, demoBotStoppedToday });
        },
        settleDemoBotPosition: (id) => {
          const state = get();
          const position = state.positions.find((item) => item.id === id && item.demoBot);
          if (!position) return 'Auto bot position is no longer open';
          if (position.demoBotMarketDriven) return 'This auto bot position must settle against its current market quote';
          const marketQuotes = quotes();
          const settledPrice = getDemoBotSettlementPrice(
            position.side,
            position.openPrice,
            getDemoBotSettlementProfitUsd(),
            position.symbol,
            position.lots,
            marketQuotes,
          );
          const currentQuote = marketQuotes[position.symbol];
          const spread = currentQuote.ask - currentQuote.bid;
          const settlementQuotes = {
            ...marketQuotes,
            [position.symbol]: position.side === 'buy'
              ? { ...currentQuote, bid: settledPrice, ask: round(settledPrice + spread, INSTRUMENTS[position.symbol].digits) }
              : { ...currentQuote, bid: round(settledPrice - spread, INSTRUMENTS[position.symbol].digits), ask: settledPrice },
          };
          const result = engine.closePosition(state, settlementQuotes, id, Date.now(), 'bot');
          if (!result.ok) return result.error;
          set({
            ...result.state,
            balanceUpdatedAt: result.state.balance !== state.balance ? Date.now() : state.balanceUpdatedAt,
            demoBotTradesCompleted: state.demoBotTradesCompleted + 1,
          });
          return null;
        },
        settleDemoBotPositionAtMarket: (id) => {
          const state = get();
          const position = state.positions.find((item) => item.id === id && item.demoBot);
          if (!position) return 'Auto bot position is no longer open';
          if (!position.demoBotMarketDriven) return 'This auto bot position uses synthetic settlement';
          const market = useMarketStore.getState();
          if (market.feedStatus !== 'connected') return 'MT5 live prices are not connected.';
          if (!market.availableSymbols.includes(position.symbol)) return `${position.symbol} is not available from the connected MT5 terminal.`;
          const result = engine.closePosition(state, quotes(), id, Date.now());
          if (!result.ok) return result.error;
          set({
            ...result.state,
            balanceUpdatedAt: result.state.balance !== state.balance ? Date.now() : state.balanceUpdatedAt,
            demoBotTradesCompleted: state.demoBotTradesCompleted + 1,
          });
          return null;
        },
        setStartingBalance: (amount) => {
          const now = Date.now();
          const result = engine.setStartingBalance(get(), amount, now);
          if (!result.ok) return result.error;
          const current = get();
          set({
            ...result.state,
            demoStartingBalance: result.state.balance,
            balanceUpdatedAt: Math.max(now, current.balanceUpdatedAt + 1),
            demoBotEnabled: false,
            demoBotRiskDay: '',
            demoBotDayStartBalance: result.state.balance,
            demoBotStoppedToday: false,
          });
          return null;
        },
        restoreBalanceFromTradex: (balance, updatedAt) => {
          if (Number.isFinite(balance) && Number.isFinite(updatedAt) && updatedAt > get().balanceUpdatedAt) {
            set({ balance, balanceUpdatedAt: updatedAt });
          }
        },
        setTradexLogin: (login) => {
          if (/^\d{1,20}$/.test(login) && get().tradexLogin !== login) set({ tradexLogin: login });
        },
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
        resetAccount: () => set({
          ...engine.initialAccount(Date.now(), get().demoStartingBalance),
          balanceUpdatedAt: Date.now(),
          demoBotControlConnected: get().demoBotControlConnected,
          demoBotSymbol: DEFAULT_BOT_CONTROL.symbol,
          demoBotLots: DEFAULT_BOT_CONTROL.lots,
          demoBotMaxPositions: DEFAULT_BOT_CONTROL.maxPositions,
          demoBotDirection: DEFAULT_BOT_CONTROL.direction,
          demoBotRestartId: 0,
          demoBotDurationSeconds: DEFAULT_BOT_CONTROL.durationSeconds,
          demoBotEnabled: false,
          demoBotTradesCompleted: 0,
          demoBotRiskDay: '',
          demoBotDayStartBalance: get().demoStartingBalance,
          demoBotStoppedToday: false,
        }),
      };
    },
    {
      name: 'piplab-account-v1',
      storage: createJSONStorage(() => AsyncStorage),
      version: 11,
      migrate: (persistedState, version) => {
        const persisted = persistedState as Partial<TradingStore>;
        const resetBalance = version < 7;
        const balanceUpdatedAt = resetBalance
          ? Date.now() + 1_000
          : typeof persisted.balanceUpdatedAt === 'number' && Number.isFinite(persisted.balanceUpdatedAt)
            ? persisted.balanceUpdatedAt
            : persisted.balance !== undefined && persisted.balance !== INITIAL_DEPOSIT ? Date.now() : 0;
        const tradexLogin = typeof persisted.tradexLogin === 'string' && /^\d{1,20}$/.test(persisted.tradexLogin)
          ? persisted.tradexLogin
          : null;
        const marketDataMode = persisted.marketDataMode === 'simulated' ? 'simulated' : 'mt5';
        const demoBotEnabled = version < 8 ? false : persisted.demoBotEnabled === true;
        const demoBotTradesCompleted = Number.isSafeInteger(persisted.demoBotTradesCompleted)
          && persisted.demoBotTradesCompleted! >= 0
          ? persisted.demoBotTradesCompleted!
          : 0;
        const demoBotSymbol = SYMBOLS.includes(persisted.demoBotSymbol as SymbolName)
          ? persisted.demoBotSymbol!
          : DEFAULT_BOT_CONTROL.symbol;
        const demoBotLots = typeof persisted.demoBotLots === 'number'
          && Number.isFinite(persisted.demoBotLots) && persisted.demoBotLots >= 0.01 && persisted.demoBotLots <= 1
          ? persisted.demoBotLots
          : DEFAULT_BOT_CONTROL.lots;
        const demoBotMaxPositions = Number.isInteger(persisted.demoBotMaxPositions)
          && persisted.demoBotMaxPositions! >= 1 && persisted.demoBotMaxPositions! <= 4
          ? persisted.demoBotMaxPositions!
          : DEFAULT_BOT_CONTROL.maxPositions;
        const demoBotDirection: BotDirection = ['auto', 'buy', 'sell'].includes(String(persisted.demoBotDirection))
          ? persisted.demoBotDirection as BotDirection
          : DEFAULT_BOT_CONTROL.direction;
        const demoBotDayStartBalance = resetBalance
          ? INITIAL_DEPOSIT
          : typeof persisted.demoBotDayStartBalance === 'number'
            && Number.isFinite(persisted.demoBotDayStartBalance) && persisted.demoBotDayStartBalance >= 0
            ? persisted.demoBotDayStartBalance
            : typeof persisted.balance === 'number' && Number.isFinite(persisted.balance)
              ? persisted.balance
              : INITIAL_DEPOSIT;
        const demoStartingBalance = resetBalance
          ? INITIAL_DEPOSIT
          : typeof persisted.demoStartingBalance === 'number'
            && Number.isFinite(persisted.demoStartingBalance)
            && persisted.demoStartingBalance >= 1
            && persisted.demoStartingBalance <= 1_000_000_000
            ? persisted.demoStartingBalance
            : typeof persisted.balance === 'number'
              && Number.isFinite(persisted.balance)
              && persisted.balance >= 1
              && persisted.balance <= 1_000_000_000
              ? persisted.balance
              : INITIAL_DEPOSIT;
        const next = {
          ...persisted,
          demoStartingBalance,
          ...(resetBalance ? { balance: INITIAL_DEPOSIT } : {}),
          balanceUpdatedAt,
          tradexLogin,
          marketDataMode,
          demoBotEnabled,
          demoBotControlConnected: false,
          demoBotSymbol,
          demoBotLots,
          demoBotMaxPositions,
          demoBotDirection,
          demoBotRestartId: Number.isInteger(persisted.demoBotRestartId) ? persisted.demoBotRestartId! : 0,
          demoBotDurationSeconds: normalizeDemoBotDuration(persisted.demoBotDurationSeconds ?? DEMO_BOT_CONFIG.defaultDurationSeconds),
          demoBotTradesCompleted,
          demoBotRiskDay: resetBalance ? '' : typeof persisted.demoBotRiskDay === 'string' ? persisted.demoBotRiskDay : '',
          demoBotDayStartBalance,
          demoBotStoppedToday: resetBalance ? false : persisted.demoBotStoppedToday === true,
        };
        if (version >= 2) return next as TradingStore;
        return { ...next, watchlist: upgradeWatchlist(persisted.watchlist) } as TradingStore;
      },
      merge: (persistedState, currentState) => ({
        ...currentState,
        ...(persistedState as Partial<TradingStore>),
        demoBotControlConnected: false,
      }),
    },
  ),
);

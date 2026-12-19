import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import type { SymbolName } from '../types';
import { SYMBOLS, TICK_MS } from '../utils/instruments';
import { useMarketStore } from './useMarketStore';
import { useTradingStore } from './useTradingStore';
import {
  createDemoBotOrder,
  DEMO_BOT_CONFIG,
  getDemoBotDayKey,
  getDemoBotSignal,
  isDemoBotDailyLossLimitReached,
  isDemoBotWin,
} from './demoBot';
import { useUiStore } from './useUiStore';
import { accountSummary } from '../utils/math';

const PRICES_KEY = 'piplab-prices-v1';

function savePrices() {
  const { ready, quotes } = useMarketStore.getState();
  if (!ready) return;
  const bids = Object.fromEntries(SYMBOLS.map((s) => [s, quotes[s].bid]));
  AsyncStorage.setItem(PRICES_KEY, JSON.stringify(bids)).catch(() => {});
}

/** Restores saved state, then drives the simulated market. Mount once, at the root. */
export function useMarketEngine() {
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let cancelled = false;
    let count = 0;
    let nextBotEntryAt = 0;

    const runDemoBot = () => {
      const account = useTradingStore.getState();
      const market = useMarketStore.getState();
      const now = Date.now();
      if (!market.ready) return;

      const today = getDemoBotDayKey(now);
      if (account.demoBotRiskDay !== today) {
        account.setDemoBotRiskState(today, account.balance, false);
        return;
      }

      let stoppedForDay = account.demoBotStoppedToday;
      const equity = accountSummary(account.balance, account.positions, market.quotes).equity;
      if (account.demoBotEnabled && !stoppedForDay
        && isDemoBotDailyLossLimitReached(account.demoBotDayStartBalance, equity)) {
        account.setDemoBotRiskState(today, account.demoBotDayStartBalance, true);
        stoppedForDay = true;
        useUiStore.getState().showToast('Auto bot paused at the 1% daily loss limit');
      }

      const botPositions = account.positions.filter((position) => position.demoBot);
      for (const position of botPositions) {
        if (typeof position.demoBotCloseAt === 'number' && now >= position.demoBotCloseAt) {
          const current = useTradingStore.getState();
          const error = current.settleDemoBotPosition(
            position.id,
            isDemoBotWin(current.demoBotTradesCompleted),
          );
          if (error) useUiStore.getState().showToast(`Auto bot could not settle: ${error}`);
        }
      }

      const current = useTradingStore.getState();
      const openBotPositions = current.positions.filter((position) => position.demoBot);
      const hasManualPositions = current.positions.some((position) => !position.demoBot);
      if (!current.demoBotEnabled || stoppedForDay || now < nextBotEntryAt
        || openBotPositions.length >= DEMO_BOT_CONFIG.maxOpenPositions
        || hasManualPositions || current.orders.length > 0) return;

      const { symbol } = DEMO_BOT_CONFIG;
      const side = getDemoBotSignal(market.ticks[symbol].map((tick) => tick.bid))
        ?? (current.demoBotTradesCompleted % 2 === 0 ? 'buy' : 'sell');

      const closeAt = now + current.demoBotDurationSeconds * 1000;
      const error = current.openMarket(createDemoBotOrder(side, closeAt));
      if (error) useUiStore.getState().showToast(`Auto bot could not trade: ${error}`);
      else nextBotEntryAt = now + DEMO_BOT_CONFIG.entryIntervalMs;
    };

    (async () => {
      // Positions must be loaded before the first tick can touch them.
      if (!useTradingStore.persist.hasHydrated()) await useTradingStore.persist.rehydrate();
      let bids: Partial<Record<SymbolName, number>> = {};
      try {
        bids = JSON.parse((await AsyncStorage.getItem(PRICES_KEY)) ?? '{}');
      } catch {
        // Unreadable prices: start from the defaults.
      }
      if (cancelled) return;
      useMarketStore.getState().init(bids);
      useTradingStore.getState().connected();
      timer = setInterval(() => {
        useMarketStore.getState().tick();
        useTradingStore.getState().onTick();
        if (Platform.OS === 'web' || AppState.currentState === 'active') runDemoBot();
        count += 1;
        if (count % 5 === 0) savePrices();
      }, TICK_MS);
    })();

    // Keeps prices continuous with open positions across restarts.
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active') savePrices(); });
    const unsubscribe = useTradingStore.subscribe((s, prev) => { if (s.positions !== prev.positions) savePrices(); });

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      sub.remove();
      unsubscribe();
    };
  }, []);

  return useMarketStore((s) => s.ready);
}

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
} from './demoBot';
import { useUiStore } from './useUiStore';
import { accountSummary } from '../utils/math';
import { fetchMt5Quotes } from './mt5MarketData';

const PRICES_KEY = 'piplab-prices-v1';

function savePrices() {
  const { ready, quotes } = useMarketStore.getState();
  if (!ready) return;
  const bids = Object.fromEntries(SYMBOLS.map((s) => [s, quotes[s].bid]));
  AsyncStorage.setItem(PRICES_KEY, JSON.stringify(bids)).catch(() => {});
}

/** Restores saved state, then drives the selected market source. Mount once, at the root. */
export function useMarketEngine() {
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let cancelled = false;
    let polling = false;
    let activeMode: 'simulated' | 'mt5' | null = null;
    let count = 0;
    let nextBotEntryAt = 0;

    const runDemoBot = () => {
      if (!useUiStore.getState().demoBalanceSyncReady) return;
      const account = useTradingStore.getState();
      const market = useMarketStore.getState();
      const now = Date.now();
      if (!market.ready) return;
      if (account.marketDataMode === 'mt5'
        && (market.feedStatus !== 'connected' || !market.availableSymbols.includes(DEMO_BOT_CONFIG.symbol))) return;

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
          const error = position.demoBotMarketDriven
            ? current.settleDemoBotPositionAtMarket(position.id)
            : current.settleDemoBotPosition(position.id);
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
      const error = current.openMarket(createDemoBotOrder(side, closeAt, current.marketDataMode === 'mt5'));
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
      const advanceMarket = async () => {
        if (polling || cancelled) return;
        polling = true;
        const mode = useTradingStore.getState().marketDataMode;
        try {
          if (mode !== activeMode) {
            activeMode = mode;
            useMarketStore.getState().setFeedStatus(mode === 'mt5' ? 'connecting' : 'simulated');
          }
          if (mode === 'mt5') {
            const snapshot = await fetchMt5Quotes().catch((error: unknown) => {
              if (!cancelled && useTradingStore.getState().marketDataMode === 'mt5') {
                const market = useMarketStore.getState();
                const message = error instanceof Error ? error.message : 'Unable to read MT5 live quotes.';
                const notify = market.feedStatus !== 'disconnected';
                market.setFeedStatus('disconnected', message);
                if (notify) {
                  console.warn('MT5 live market feed is unavailable.', error);
                  useUiStore.getState().showToast('MT5 live market feed disconnected');
                }
              }
              return null;
            });
            if (!snapshot) return;
            if (cancelled || useTradingStore.getState().marketDataMode !== 'mt5') return;
            const previousStatus = useMarketStore.getState().feedStatus;
            useMarketStore.getState().applyLiveQuotes(snapshot.quotes, snapshot.availableSymbols);
            if (previousStatus !== 'connected') useUiStore.getState().showToast('Connected to live MT5 market');
          } else {
            useMarketStore.getState().tick();
          }

          if (mode === 'simulated' || useMarketStore.getState().feedStatus === 'connected') {
            useTradingStore.getState().onTick();
            if (Platform.OS === 'web' || AppState.currentState === 'active') runDemoBot();
          }
          count += 1;
          if (count % 5 === 0) savePrices();
        } finally {
          polling = false;
        }
      };

      const mode = useTradingStore.getState().marketDataMode;
      activeMode = mode;
      useMarketStore.getState().setFeedStatus(mode === 'mt5' ? 'connecting' : 'simulated');
      void advanceMarket();
      timer = setInterval(() => { void advanceMarket(); }, TICK_MS);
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

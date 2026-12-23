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
  summarizeDemoBotHistory,
} from './demoBot';
import { useUiStore } from './useUiStore';
import { accountSummary } from '../utils/math';
import { fetchMt5Quotes } from './mt5MarketData';
import { fetchBotControl, publishBotRuntime, updateBotControl } from './botControl';

const PRICES_KEY = 'piplab-prices-v1';
const BOT_CONTROL_FIELDS = [
  'demoBotEnabled', 'demoBotSymbol', 'demoBotLots', 'demoBotMaxPositions',
  'demoBotDirection', 'demoBotDurationSeconds',
] as const;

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
    let lastQuoteLatencyMs: number | null = null;
    let botControlSyncReady = false;
    let applyingRemoteBotControl = false;
    let lastControlUpdatedAt = 0;
    let botControlUnsubscribe: (() => void) | undefined;
    let controlWrites = Promise.resolve();
    let controlErrorShown = false;
    let runtimeErrorShown = false;
    let lastRestartId = 0;

    const runDemoBot = () => {
      if (!useUiStore.getState().demoBalanceSyncReady) return;
      const account = useTradingStore.getState();
      const market = useMarketStore.getState();
      const now = Date.now();
      if (!market.ready) return;
      if (!account.demoBotControlConnected) return;
      if (account.marketDataMode === 'mt5'
        && (market.feedStatus !== 'connected' || !market.availableSymbols.includes(account.demoBotSymbol))) return;
      if (account.demoBotRestartId !== lastRestartId) {
        lastRestartId = account.demoBotRestartId;
        nextBotEntryAt = 0;
      }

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
        || openBotPositions.length >= current.demoBotMaxPositions
        || hasManualPositions || current.orders.length > 0) return;

      const { demoBotSymbol: symbol } = current;
      const side = current.demoBotDirection === 'auto'
        ? getDemoBotSignal(market.ticks[symbol].map((tick) => tick.bid))
          ?? (current.demoBotTradesCompleted % 2 === 0 ? 'buy' : 'sell')
        : current.demoBotDirection;

      const closeAt = now + current.demoBotDurationSeconds * 1000;
      const error = current.openMarket(createDemoBotOrder(
        side,
        closeAt,
        current.marketDataMode === 'mt5',
        symbol,
        current.demoBotLots,
      ));
      if (error) useUiStore.getState().showToast(`Auto bot could not trade: ${error}`);
      else nextBotEntryAt = now + DEMO_BOT_CONFIG.entryIntervalMs;
    };

    const syncBotControl = async () => {
      try {
        const snapshot = await fetchBotControl();
        const store = useTradingStore.getState();
        const wasConnected = store.demoBotControlConnected;
        store.setDemoBotControlConnected(true);
        controlErrorShown = false;

        if (!botControlSyncReady || !wasConnected || snapshot.control.updatedAt > lastControlUpdatedAt) {
          applyingRemoteBotControl = true;
          store.applyDemoBotControl(snapshot.control);
          applyingRemoteBotControl = false;
          lastControlUpdatedAt = snapshot.control.updatedAt;
        }

        if (!botControlSyncReady) {
          botControlSyncReady = true;
          botControlUnsubscribe = useTradingStore.subscribe((state, previous) => {
            if (!botControlSyncReady || applyingRemoteBotControl
              || !BOT_CONTROL_FIELDS.some((field) => state[field] !== previous[field])) return;

            const update = {
              enabled: state.demoBotEnabled,
              symbol: state.demoBotSymbol,
              lots: state.demoBotLots,
              maxPositions: state.demoBotMaxPositions,
              direction: state.demoBotDirection,
              durationSeconds: state.demoBotDurationSeconds,
            };
            controlWrites = controlWrites.then(async () => {
              const saved = await updateBotControl(update);
              lastControlUpdatedAt = Math.max(lastControlUpdatedAt, saved.control.updatedAt);
              useTradingStore.getState().setDemoBotControlConnected(true);
            }).catch((error: unknown) => {
              useTradingStore.getState().setDemoBotControlConnected(false);
              if (!controlErrorShown) {
                controlErrorShown = true;
                console.warn('Could not sync PipLab bot controls to the local bridge.', error);
                useUiStore.getState().showToast('Bot controls could not sync with the local bridge');
              }
            });
          });
        }
      } catch (error) {
        useTradingStore.getState().setDemoBotControlConnected(false);
        if (!controlErrorShown) {
          controlErrorShown = true;
          console.warn('Local bot control bridge is unavailable.', error);
          useUiStore.getState().showToast('Local bot control bridge unavailable');
        }
      }
    };

    const publishBotStatus = async () => {
      const account = useTradingStore.getState();
      const market = useMarketStore.getState();
      if (!market.ready) return;
      const summary = accountSummary(account.balance, account.positions, market.quotes);
      const stats = summarizeDemoBotHistory(account.history);
      try {
        await publishBotRuntime({
          feedStatus: market.feedStatus,
          marketDataMode: account.marketDataMode,
          latencyMs: lastQuoteLatencyMs,
          server: null,
          availableSymbols: market.availableSymbols,
          balance: summary.balance,
          equity: summary.equity,
          freeMargin: summary.freeMargin,
          profit: summary.profit,
          openBotPositions: account.positions.filter((position) => position.demoBot).length,
          stats,
        });
        runtimeErrorShown = false;
      } catch (error) {
        if (!runtimeErrorShown) {
          runtimeErrorShown = true;
          console.warn('Could not publish PipLab bot status to the local bridge.', error);
        }
      }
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
          await syncBotControl();
          if (mode !== activeMode) {
            activeMode = mode;
            useMarketStore.getState().setFeedStatus(mode === 'mt5' ? 'connecting' : 'simulated');
          }
          if (mode === 'mt5') {
            const quoteStartedAt = Date.now();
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
            lastQuoteLatencyMs = Date.now() - quoteStartedAt;
            if (cancelled || useTradingStore.getState().marketDataMode !== 'mt5') return;
            const previousStatus = useMarketStore.getState().feedStatus;
            useMarketStore.getState().applyLiveQuotes(snapshot.quotes, snapshot.availableSymbols);
            if (previousStatus !== 'connected') useUiStore.getState().showToast('Connected to live MT5 market');
          } else {
            lastQuoteLatencyMs = null;
            useMarketStore.getState().tick();
          }

          if (mode === 'simulated' || useMarketStore.getState().feedStatus === 'connected') {
            useTradingStore.getState().onTick();
            if (Platform.OS === 'web' || AppState.currentState === 'active') runDemoBot();
          }
          count += 1;
          if (count % 5 === 0) savePrices();
        } finally {
          await publishBotStatus();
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
      botControlUnsubscribe?.();
      sub.remove();
      unsubscribe();
    };
  }, []);

  return useMarketStore((s) => s.ready);
}

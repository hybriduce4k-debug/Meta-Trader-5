import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import type { SymbolName } from '../types';
import { SYMBOLS, TICK_MS } from '../utils/instruments';
import { useMarketStore } from './useMarketStore';
import { useTradingStore } from './useTradingStore';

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

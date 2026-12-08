import { create } from 'zustand';
import type { Candle, Quotes, SymbolName, Timeframe } from '../types';
import { INSTRUMENTS, SYMBOLS } from '../utils/instruments';
import { makeTick, nextTick, seedCandles, timeframeEntries, updateCandles } from './engine';

export interface TickPoint { bid: number; ask: number }
type CandleBook = Record<SymbolName, Record<Timeframe, Candle[]>>;

interface MarketState {
  ready: boolean;
  quotes: Quotes;
  candles: CandleBook;
  ticks: Record<SymbolName, TickPoint[]>;
  init: (lastBids: Partial<Record<SymbolName, number>>) => void;
  tick: () => void;
}

const bySymbol = <T,>(build: (s: SymbolName) => T) =>
  Object.fromEntries(SYMBOLS.map((s) => [s, build(s)])) as Record<SymbolName, T>;

export const useMarketStore = create<MarketState>((set, get) => ({
  ready: false,
  quotes: {} as Quotes,
  candles: {} as CandleBook,
  ticks: {} as Record<SymbolName, TickPoint[]>,

  init: (lastBids) => {
    if (get().ready) return;
    const now = Date.now();
    const quotes = bySymbol((s) => makeTick(s, lastBids[s] ?? INSTRUMENTS[s].startPrice, now));
    const candles = bySymbol((s) => Object.fromEntries(
      timeframeEntries.map(([tf, ms]) => [tf, seedCandles(s, ms, quotes[s].bid, now)]),
    ) as Record<Timeframe, Candle[]>);
    // Start the day's high/low from the daily candle rather than a single price.
    for (const s of SYMBOLS) {
      const day = candles[s].D1[candles[s].D1.length - 1];
      quotes[s] = { ...quotes[s], high: Math.max(day.high, quotes[s].bid), low: Math.min(day.low, quotes[s].bid) };
    }
    set({ ready: true, quotes, candles, ticks: bySymbol((s) => [{ bid: quotes[s].bid, ask: quotes[s].ask }]) });
  },

  tick: () => {
    const { quotes, candles, ticks } = get();
    const now = Date.now();
    const nextQuotes = bySymbol((s) => nextTick(quotes[s], now));
    set({
      quotes: nextQuotes,
      candles: bySymbol((s) => Object.fromEntries(
        timeframeEntries.map(([tf, ms]) => [tf, updateCandles(candles[s][tf], nextQuotes[s].bid, ms, now)]),
      ) as Record<Timeframe, Candle[]>),
      ticks: bySymbol((s) => [...ticks[s], { bid: nextQuotes[s].bid, ask: nextQuotes[s].ask }].slice(-60)),
    });
  },
}));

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
  feedStatus: 'simulated' | 'connecting' | 'connected' | 'disconnected';
  feedError: string | null;
  availableSymbols: SymbolName[];
  lastLiveUpdateAt: number | null;
  init: (lastBids: Partial<Record<SymbolName, number>>) => void;
  tick: () => void;
  setFeedStatus: (status: MarketState['feedStatus'], error?: string | null) => void;
  applyLiveQuotes: (quotes: Partial<Record<SymbolName, LiveQuote>>, availableSymbols: SymbolName[]) => void;
  setHistoricalCandles: (symbol: SymbolName, timeframe: Timeframe, candles: Candle[]) => void;
}

export interface LiveQuote { bid: number; ask: number; high: number; low: number; time: number }

const bySymbol = <T,>(build: (s: SymbolName) => T) =>
  Object.fromEntries(SYMBOLS.map((s) => [s, build(s)])) as Record<SymbolName, T>;

export const useMarketStore = create<MarketState>((set, get) => ({
  ready: false,
  quotes: {} as Quotes,
  candles: {} as CandleBook,
  ticks: {} as Record<SymbolName, TickPoint[]>,
  feedStatus: 'simulated',
  feedError: null,
  availableSymbols: SYMBOLS,
  lastLiveUpdateAt: null,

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

  setFeedStatus: (feedStatus, feedError = null) => set({
    feedStatus,
    feedError,
    availableSymbols: feedStatus === 'simulated' ? SYMBOLS : [],
  }),

  applyLiveQuotes: (liveQuotes, availableSymbols) => {
    const { quotes, candles, ticks } = get();
    const nextQuotes = { ...quotes };
    const nextCandles = { ...candles };
    const nextTicks = { ...ticks };
    const now = Date.now();

    for (const symbol of availableSymbols) {
      const live = liveQuotes[symbol];
      if (!live) continue;
      const previous = quotes[symbol];
      const next = {
        symbol,
        ...live,
        direction: live.bid > previous.bid ? 'up' as const : live.bid < previous.bid ? 'down' as const : previous.direction,
      };
      nextQuotes[symbol] = next;
      nextCandles[symbol] = Object.fromEntries(
        timeframeEntries.map(([timeframe, interval]) => [
          timeframe,
          updateCandles(candles[symbol][timeframe], live.bid, interval, live.time || now),
        ]),
      ) as Record<Timeframe, Candle[]>;
      nextTicks[symbol] = [...ticks[symbol], { bid: live.bid, ask: live.ask }].slice(-60);
    }

    set({
      quotes: nextQuotes,
      candles: nextCandles,
      ticks: nextTicks,
      feedStatus: 'connected',
      feedError: null,
      availableSymbols,
      lastLiveUpdateAt: now,
    });
  },

  setHistoricalCandles: (symbol, timeframe, candles) => {
    if (candles.length === 0) return;
    set((state) => ({
      candles: {
        ...state.candles,
        [symbol]: { ...state.candles[symbol], [timeframe]: candles.slice(-140) },
      },
    }));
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

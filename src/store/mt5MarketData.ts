import type { Candle, SymbolName, Timeframe } from '../types';
import { SYMBOLS } from '../utils/instruments';
import type { LiveQuote } from './useMarketStore';

const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:4174/api/market';

function bridgeUrl() {
  return (process.env.EXPO_PUBLIC_MT5_BRIDGE_URL || DEFAULT_BRIDGE_URL).replace(/\/+$/, '');
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function errorFromPayload(value: unknown, fallback: string) {
  const record = asRecord(value);
  return typeof record?.error === 'string' ? record.error : fallback;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function parseQuote(value: unknown): LiveQuote | null {
  const record = asRecord(value);
  if (!record) return null;
  const { bid, ask, high, low, time } = record;
  if (!isFiniteNumber(bid) || !isFiniteNumber(ask) || !isFiniteNumber(high) || !isFiniteNumber(low) || !isFiniteNumber(time)) return null;
  if (bid <= 0 || ask < bid || high <= 0 || low <= 0 || high < low) return null;
  return { bid, ask, high, low, time };
}

export async function fetchMt5Quotes(signal?: AbortSignal) {
  const query = encodeURIComponent(SYMBOLS.join(','));
  const response = await fetch(`${bridgeUrl()}/quotes?symbols=${query}`, { cache: 'no-store', signal });
  const payload: unknown = await response.json();
  const record = asRecord(payload);
  if (!response.ok || record?.connected !== true) {
    throw new Error(errorFromPayload(payload, `MT5 quote bridge returned ${response.status}`));
  }
  const rawQuotes = asRecord(record.quotes);
  if (!rawQuotes) throw new Error('MT5 quote bridge returned an invalid quote payload.');

  const quotes: Partial<Record<SymbolName, LiveQuote>> = {};
  for (const symbol of SYMBOLS) {
    const quote = parseQuote(rawQuotes[symbol]);
    if (quote) quotes[symbol] = quote;
  }
  const availableSymbols = SYMBOLS.filter((symbol) => quotes[symbol] !== undefined);
  if (availableSymbols.length === 0) {
    throw new Error('No supported MT5 symbols have live quotes. Check Market Watch in MT5.');
  }
  return { quotes, availableSymbols };
}

function parseCandle(value: unknown): Candle | null {
  const record = asRecord(value);
  if (!record) return null;
  const { time, open, high, low, close } = record;
  if (!isFiniteNumber(time) || !isFiniteNumber(open) || !isFiniteNumber(high) || !isFiniteNumber(low) || !isFiniteNumber(close)) return null;
  if (open <= 0 || high <= 0 || low <= 0 || close <= 0
    || high < Math.max(open, close) || low > Math.min(open, close)) return null;
  return { time, open, high, low, close };
}

export async function fetchMt5Candles(symbol: SymbolName, timeframe: Timeframe, signal?: AbortSignal) {
  const query = new URLSearchParams({ symbol, timeframe, count: '140' });
  const response = await fetch(`${bridgeUrl()}/candles?${query}`, { cache: 'no-store', signal });
  const payload: unknown = await response.json();
  const record = asRecord(payload);
  if (!response.ok || record?.connected !== true) {
    throw new Error(errorFromPayload(payload, `MT5 candle bridge returned ${response.status}`));
  }
  if (!Array.isArray(record.candles)) throw new Error('MT5 candle bridge returned an invalid candle payload.');
  const candles = record.candles.map(parseCandle).filter((candle): candle is Candle => candle !== null);
  if (candles.length === 0) throw new Error(`MT5 has no ${timeframe} history for ${symbol}.`);
  return candles;
}

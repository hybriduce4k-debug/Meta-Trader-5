import type { Instrument, SymbolName, Timeframe } from '../types';

// Starting prices are for simulated mode; MT5 live mode replaces them with terminal quotes.
export const INSTRUMENTS: Record<SymbolName, Instrument> = {
  XAGUSD: { symbol: 'XAGUSD', description: 'Silver vs US Dollar', digits: 3, contractSize: 5000, quote: 'USD', base: 'XAG', spreadPoints: 30, startPrice: 32.5, volatility: 0.00012 },
  XAUUSD: { symbol: 'XAUUSD', description: 'Gold vs US Dollar', digits: 2, contractSize: 100, quote: 'USD', base: 'XAU', spreadPoints: 25, startPrice: 4200, volatility: 0.0001 },
  XPDUSD: { symbol: 'XPDUSD', description: 'Palladium vs US Dollar', digits: 2, contractSize: 100, quote: 'USD', base: 'XPD', spreadPoints: 250, startPrice: 1020, volatility: 0.00015 },
  XPTUSD: { symbol: 'XPTUSD', description: 'Platinum vs US Dollar', digits: 2, contractSize: 100, quote: 'USD', base: 'XPT', spreadPoints: 200, startPrice: 1000, volatility: 0.00012 },
  XAUEUR: { symbol: 'XAUEUR', description: 'Gold vs Euro', digits: 2, contractSize: 100, quote: 'EUR', base: 'XAU', spreadPoints: 25, startPrice: 3900, volatility: 0.0001 },
  XAGEUR: { symbol: 'XAGEUR', description: 'Silver vs Euro', digits: 3, contractSize: 5000, quote: 'EUR', base: 'XAG', spreadPoints: 30, startPrice: 29, volatility: 0.00012 },
  BCHUSD: { symbol: 'BCHUSD', description: 'Bitcoin Cash vs US Dollar', digits: 2, contractSize: 1, quote: 'USD', base: 'BCH', spreadPoints: 150, startPrice: 600, volatility: 0.00025 },
  BNBUSD: { symbol: 'BNBUSD', description: 'BNB vs US Dollar', digits: 2, contractSize: 1, quote: 'USD', base: 'BNB', spreadPoints: 100, startPrice: 650, volatility: 0.0002 },
  BTCUSD: { symbol: 'BTCUSD', description: 'Bitcoin vs US Dollar', digits: 2, contractSize: 1, quote: 'USD', base: 'BTC', spreadPoints: 1500, startPrice: 90000, volatility: 0.0002 },
  DSHUSD: { symbol: 'DSHUSD', description: 'Dash vs US Dollar', digits: 2, contractSize: 1, quote: 'USD', base: 'DSH', spreadPoints: 30, startPrice: 50, volatility: 0.00025 },
  EURUSD: { symbol: 'EURUSD', description: 'Euro vs US Dollar', digits: 5, contractSize: 100000, quote: 'USD', base: 'EUR', spreadPoints: 12, startPrice: 1.16, volatility: 0.00004 },
  GBPUSD: { symbol: 'GBPUSD', description: 'Great Britain Pound vs US Dollar', digits: 5, contractSize: 100000, quote: 'USD', base: 'GBP', spreadPoints: 15, startPrice: 1.33, volatility: 0.00005 },
  USDJPY: { symbol: 'USDJPY', description: 'US Dollar vs Japanese Yen', digits: 3, contractSize: 100000, quote: 'JPY', base: 'USD', spreadPoints: 14, startPrice: 155, volatility: 0.00004 },
  V75: { symbol: 'V75', description: 'Volatility 75 Index (synthetic)', digits: 2, contractSize: 1, quote: 'USD', base: 'V75', spreadPoints: 1200, startPrice: 100000, volatility: 0.00045 },
};

export const SYMBOLS = Object.keys(INSTRUMENTS) as SymbolName[];
export const ADDED_SYMBOLS: SymbolName[] = ['XAGUSD', 'XPDUSD', 'XPTUSD', 'XAUEUR', 'XAGEUR', 'BCHUSD', 'BNBUSD', 'DSHUSD'];
const LEGACY_DEFAULT_WATCHLIST: SymbolName[] = ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'BTCUSD', 'V75'];

export function upgradeWatchlist(watchlist?: SymbolName[]) {
  const previousDefault = [...LEGACY_DEFAULT_WATCHLIST, ...ADDED_SYMBOLS];
  const matches = (list: SymbolName[]) =>
    watchlist?.length === list.length && list.every((symbol, index) => watchlist[index] === symbol);
  if (!watchlist || matches(LEGACY_DEFAULT_WATCHLIST) || matches(previousDefault)) return [...SYMBOLS];
  return [...watchlist, ...ADDED_SYMBOLS.filter((symbol) => !watchlist.includes(symbol))];
}

export const TIMEFRAMES: Record<Timeframe, number> = {
  M1: 60_000,
  M5: 300_000,
  M15: 900_000,
  H1: 3_600_000,
  H4: 14_400_000,
  D1: 86_400_000,
};

export const LEVERAGE = 500;
export const INITIAL_DEPOSIT = 500;
export const MIN_STARTING_BALANCE = 1;
export const MAX_STARTING_BALANCE = 1_000_000_000;
export const ACCOUNT = { name: 'Nelson Laurent', server: 'MetaQuotes-Demo', id: '50948210' };
export const TICK_MS = 800;

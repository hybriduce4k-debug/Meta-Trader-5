export type SymbolName =
  | 'XAGUSD' | 'XAUUSD' | 'XPDUSD' | 'XPTUSD' | 'XAUEUR' | 'XAGEUR'
  | 'BCHUSD' | 'BNBUSD' | 'BTCUSD' | 'DSHUSD'
  | 'EURUSD' | 'GBPUSD' | 'USDJPY' | 'V75';
export type Timeframe = 'M1' | 'M5' | 'M15' | 'M30' | 'H1' | 'H4' | 'D1' | 'W1' | 'MN1';
export type ChartType = 'bars' | 'candles' | 'line';
export type IndicatorId = 'sma20' | 'ema50' | 'bollinger20' | 'rsi14' | 'macd' | 'atr14';
export type DrawingMode = 'horizontal' | 'trendline';
export type Side = 'buy' | 'sell';
export type AlertDirection = 'above' | 'below';
export type PendingType = 'buy_limit' | 'sell_limit' | 'buy_stop' | 'sell_stop' | 'buy_stop_limit' | 'sell_stop_limit';
export type OrderType = 'market' | PendingType;
export type CloseReason = 'manual' | 'sl' | 'tp';

export interface Instrument {
  symbol: SymbolName;
  description: string;
  digits: number;
  contractSize: number;
  /** Currency the price is quoted in; JPY P&L must be converted to USD. */
  quote: 'USD' | 'JPY' | 'EUR';
  /** Currency the contract is denominated in; USD-base pairs need no price in margin. */
  base: string;
  spreadPoints: number;
  startPrice: number;
  /** Standard deviation of the log return for one 800 ms tick. */
  volatility: number;
}

export interface SymbolTick {
  symbol: SymbolName;
  bid: number;
  ask: number;
  high: number;
  low: number;
  direction: 'up' | 'down';
  time: number;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export type ChartDrawing =
  | { id: string; symbol: SymbolName; timeframe: Timeframe; type: 'horizontal'; price: number }
  | { id: string; symbol: SymbolName; timeframe: Timeframe; type: 'trendline'; from: { time: number; price: number }; to: { time: number; price: number } };

export interface Position {
  id: number;
  symbol: SymbolName;
  side: Side;
  lots: number;
  openPrice: number;
  openTime: number;
  sl?: number;
  tp?: number;
  swap: number;
  commission: number;
}

export interface Order {
  id: number;
  symbol: SymbolName;
  type: PendingType;
  lots: number;
  price: number;
  limitPrice?: number;
  sl?: number;
  tp?: number;
  createdTime: number;
}

export interface HistoryDeal extends Position {
  closePrice: number;
  closeTime: number;
  profit: number;
  reason: CloseReason;
}

export interface JournalEntry {
  id: number;
  time: number;
  source: 'Network' | 'Trades' | 'System';
  text: string;
}

export interface Message {
  id: number;
  time: number;
  title: string;
  body: string;
  read: boolean;
}

export interface PriceAlert {
  id: number;
  symbol: SymbolName;
  direction: AlertDirection;
  price: number;
  createdTime: number;
}

export interface AccountState {
  balance: number;
  positions: Position[];
  orders: Order[];
  alerts: PriceAlert[];
  history: HistoryDeal[];
  journal: JournalEntry[];
  messages: Message[];
  nextId: number;
}

export type Quotes = Record<SymbolName, SymbolTick>;

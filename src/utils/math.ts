import type { Position, Quotes, Side, SymbolName } from '../types';
import { INSTRUMENTS, LEVERAGE } from './instruments';

export const round = (value: number, digits: number) => Number(value.toFixed(digits));
export const point = (symbol: SymbolName) => 10 ** -INSTRUMENTS[symbol].digits;

/** Profit in USD for a position closed at `closePrice`. */
export function profitAt(
  symbol: SymbolName, side: Side, lots: number, openPrice: number, closePrice: number, quotes?: Quotes,
) {
  const { contractSize, quote } = INSTRUMENTS[symbol];
  const diff = side === 'buy' ? closePrice - openPrice : openPrice - closePrice;
  const raw = diff * lots * contractSize;
  if (quote === 'JPY') {
    const usdJpy = quotes
      ? raw >= 0 ? quotes.USDJPY.ask : quotes.USDJPY.bid
      : closePrice;
    return raw / usdJpy;
  }
  if (quote === 'EUR') {
    const eurUsd = quotes ? raw >= 0 ? quotes.EURUSD.bid : quotes.EURUSD.ask : INSTRUMENTS.EURUSD.startPrice;
    return raw * eurUsd;
  }
  return raw;
}

/** Buys close at the bid, sells close at the ask. */
export const closingPrice = (p: Pick<Position, 'symbol' | 'side'>, quotes: Quotes) =>
  p.side === 'buy' ? quotes[p.symbol].bid : quotes[p.symbol].ask;

export const floatingProfit = (p: Position, quotes: Quotes) => {
  return profitAt(p.symbol, p.side, p.lots, p.openPrice, closingPrice(p, quotes), quotes);
};

/** Required USD margin from current mark price, contract size, leverage, and conversion quotes. */
export function marginFor(symbol: SymbolName, lots: number, price: number, quotes?: Quotes) {
  const { contractSize, base, quote } = INSTRUMENTS[symbol];
  const margin = (lots * contractSize * (base === 'USD' ? 1 : price)) / LEVERAGE;
  return quote === 'EUR'
    ? margin * (quotes?.EURUSD.ask ?? INSTRUMENTS.EURUSD.startPrice)
    : margin;
}

export function accountSummary(balance: number, positions: Position[], quotes: Quotes) {
  const profit = positions.reduce((sum, p) => sum + floatingProfit(p, quotes) + p.swap + p.commission, 0);
  const margin = positions.reduce((sum, p) => sum + marginFor(p.symbol, p.lots, quotes[p.symbol].ask, quotes), 0);
  const equity = balance + profit;
  return {
    balance,
    profit,
    equity,
    margin,
    freeMargin: equity - margin,
    marginLevel: margin > 0 ? (equity / margin) * 100 : null,
  };
}

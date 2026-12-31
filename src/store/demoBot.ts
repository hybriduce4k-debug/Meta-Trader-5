import type { OrderRequest } from './engine';
import type { HistoryDeal, Quotes, Side, SymbolName } from '../types';
import { round } from '../utils/math';
import { INSTRUMENTS } from '../utils/instruments';

export const DEMO_BOT_CONFIG = {
  symbol: 'XAUUSD',
  lots: 0.01,
  lookbackTicks: 12,
  signalThreshold: 0.15,
  maxOpenPositions: 1,
  entryIntervalMs: 30_000,
  syntheticResultLimitUsd: 0.25,
  dailyLossLimitPercent: 0.01,
  defaultDurationSeconds: 30,
} as const;

export function normalizeDemoBotDuration(seconds: number): number {
  if (!Number.isFinite(seconds)) return DEMO_BOT_CONFIG.defaultDurationSeconds;
  return Math.min(60, Math.max(1, Math.round(seconds)));
}

export function summarizeDemoBotHistory(
  deals: readonly Pick<HistoryDeal, 'demoBot' | 'profit'>[],
) {
  const botDeals = deals.filter((deal) => deal.demoBot);
  const wins = botDeals.filter((deal) => deal.profit > 0).length;
  const losses = botDeals.filter((deal) => deal.profit < 0).length;
  return {
    closed: botDeals.length,
    wins,
    losses,
    winRate: botDeals.length === 0 ? null : (wins / botDeals.length) * 100,
    profit: botDeals.reduce((total, deal) => total + deal.profit, 0),
  };
}

export function isDemoBotDailyLossLimitReached(startingBalance: number, equity: number): boolean {
  if (!Number.isFinite(startingBalance) || startingBalance <= 0 || !Number.isFinite(equity)) return false;
  return equity <= startingBalance * (1 - DEMO_BOT_CONFIG.dailyLossLimitPercent);
}

export function getDemoBotDayKey(time: number): string {
  const date = new Date(time);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function getDemoBotSignal(bids: readonly number[]): Side | null {
  const { lookbackTicks, signalThreshold } = DEMO_BOT_CONFIG;
  if (bids.length < lookbackTicks) return null;

  const samples = bids.slice(-lookbackTicks);
  if (samples.some((bid) => !Number.isFinite(bid))) return null;
  const half = lookbackTicks / 2;
  const average = (values: readonly number[]) => values.reduce((total, value) => total + value, 0) / values.length;
  const momentum = average(samples.slice(half)) - average(samples.slice(0, half));

  if (momentum >= signalThreshold) return 'buy';
  if (momentum <= -signalThreshold) return 'sell';
  return null;
}

export function createDemoBotOrder(
  side: Side,
  closeAt: number,
  marketDriven = false,
  symbol: SymbolName = DEMO_BOT_CONFIG.symbol,
  lots: number = DEMO_BOT_CONFIG.lots,
): OrderRequest & {
  side: Side;
  demoBot: true;
  demoBotCloseAt: number;
  demoBotMarketDriven?: boolean;
} {
  return {
    symbol,
    side,
    lots,
    demoBot: true,
    demoBotCloseAt: closeAt,
    ...(marketDriven ? { demoBotMarketDriven: true } : {}),
  };
}

export function getDemoBotSettlementPrice(
  side: Side,
  openPrice: number,
  profitUsd: number,
  symbol: SymbolName = DEMO_BOT_CONFIG.symbol,
  lots: number = DEMO_BOT_CONFIG.lots,
  quotes?: Quotes,
): number {
  const direction = side === 'buy' ? 1 : -1;
  const instrument = INSTRUMENTS[symbol];
  const contractValue = lots * instrument.contractSize;
  if (!(contractValue > 0) || !Number.isFinite(profitUsd)) {
    throw new Error('Invalid simulated demo bot settlement inputs.');
  }
  if (instrument.quote === 'JPY') {
    const denominator = direction * contractValue - profitUsd;
    if (denominator === 0) throw new Error('The requested demo bot result cannot be represented.');
    const spread = quotes ? quotes[symbol].ask - quotes[symbol].bid : 0;
    const conversionOffset = side === 'buy' && profitUsd > 0 ? spread
      : side === 'sell' && profitUsd < 0 ? -spread
        : 0;
    return round(
      (direction * openPrice * contractValue + profitUsd * conversionOffset) / denominator,
      instrument.digits,
    );
  }
  const quoteConversion = instrument.quote === 'EUR'
    ? (profitUsd >= 0
      ? quotes?.EURUSD.bid ?? INSTRUMENTS.EURUSD.startPrice
      : quotes?.EURUSD.ask ?? INSTRUMENTS.EURUSD.startPrice)
    : 1;
  const priceChange = profitUsd / (quoteConversion * contractValue);
  return round(openPrice + direction * priceChange, instrument.digits);
}

export function getDemoBotSettlementProfitUsd(random: () => number = Math.random): number {
  const sample = Math.max(0, Math.min(1 - Number.EPSILON, random()));
  const maxCents = Math.round(DEMO_BOT_CONFIG.syntheticResultLimitUsd * 100);
  const outcome = Math.floor(sample * maxCents * 2);
  const cents = outcome < maxCents ? outcome - maxCents : outcome - maxCents + 1;
  return cents / 100;
}

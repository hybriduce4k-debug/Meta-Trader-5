import { create } from 'zustand';
import type { AccountState, HistoryDeal, Position, Quotes, SymbolName } from '../types';
import { SYMBOLS } from '../utils/instruments';
import { closingPrice, floatingProfit, marginFor } from '../utils/math';

export type TradeApp = 'piplab' | 'deriv';
export const TRADE_SYNC_APP: TradeApp = 'piplab';

export type SharedContractType = 'CALL' | 'PUT' | 'ACCU';

export interface SharedTradeMetadata {
  sourceSymbol?: string;
  contractType?: SharedContractType;
  stake?: number;
}

export interface SharedPositionSnapshot extends Position {
  sourceSymbol?: string;
  contractType?: SharedContractType;
  stake?: number;
  markPrice: number;
  floatingProfit: number;
  margin: number;
  demoBotMarketDriven?: boolean;
}

export interface MirroredPosition extends SharedPositionSnapshot {
  sourceApp: TradeApp;
}

export interface MirroredHistoryDeal extends HistoryDeal, SharedTradeMetadata {
  sourceApp: TradeApp;
}

export interface TradeSnapshot {
  updatedAt: number;
  positions: SharedPositionSnapshot[];
  history: HistoryDeal[];
}

const MAX_SHARED_HISTORY = 2_000;
const MAX_SHARED_POSITIONS = 250;
const TRADE_APPS: TradeApp[] = ['piplab', 'deriv'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isSymbolName(value: unknown): value is SymbolName {
  return typeof value === 'string' && SYMBOLS.some((symbol) => symbol === value);
}

function parsePositionBase(value: unknown): Position & SharedTradeMetadata {
  if (!isRecord(value)
    || typeof value.id !== 'number'
    || !Number.isSafeInteger(value.id)
    || !isSymbolName(value.symbol)
    || (value.side !== 'buy' && value.side !== 'sell')
    || !isFiniteNumber(value.lots) || value.lots <= 0
    || !isFiniteNumber(value.openPrice) || value.openPrice <= 0
    || typeof value.openTime !== 'number'
    || !Number.isSafeInteger(value.openTime)
    || !isFiniteNumber(value.swap)
    || !isFiniteNumber(value.commission)
    || (value.sl !== undefined && !isFiniteNumber(value.sl))
    || (value.tp !== undefined && !isFiniteNumber(value.tp))
    || (value.demoBot !== undefined && typeof value.demoBot !== 'boolean')
    || (value.demoBotCloseAt !== undefined && !isFiniteNumber(value.demoBotCloseAt))
    || (value.demoBotMarketDriven !== undefined && typeof value.demoBotMarketDriven !== 'boolean')
    || (value.sourceSymbol !== undefined
      && (typeof value.sourceSymbol !== 'string' || !/^[A-Z0-9_]{1,16}$/.test(value.sourceSymbol)))
    || (value.contractType !== undefined
      && value.contractType !== 'CALL' && value.contractType !== 'PUT' && value.contractType !== 'ACCU')
    || (value.stake !== undefined && (!isFiniteNumber(value.stake) || value.stake <= 0))) {
    throw new Error('Trade bridge returned an invalid position.');
  }

  return {
    id: value.id,
    symbol: value.symbol,
    side: value.side,
    lots: value.lots,
    openPrice: value.openPrice,
    openTime: value.openTime,
    sl: typeof value.sl === 'number' ? value.sl : undefined,
    tp: typeof value.tp === 'number' ? value.tp : undefined,
    swap: value.swap,
    commission: value.commission,
    demoBot: typeof value.demoBot === 'boolean' ? value.demoBot : undefined,
    demoBotCloseAt: isFiniteNumber(value.demoBotCloseAt) ? value.demoBotCloseAt : undefined,
    demoBotMarketDriven: typeof value.demoBotMarketDriven === 'boolean'
      ? value.demoBotMarketDriven
      : undefined,
    sourceSymbol: typeof value.sourceSymbol === 'string' ? value.sourceSymbol : undefined,
    contractType: value.contractType === 'CALL' || value.contractType === 'PUT' || value.contractType === 'ACCU'
      ? value.contractType
      : undefined,
    stake: isFiniteNumber(value.stake) ? value.stake : undefined,
  };
}

function parseSharedPosition(value: unknown, sourceApp: TradeApp): MirroredPosition {
  const position = parsePositionBase(value);
  if (!isRecord(value)
    || !isFiniteNumber(value.markPrice) || value.markPrice <= 0
    || !isFiniteNumber(value.floatingProfit)
    || !isFiniteNumber(value.margin) || value.margin < 0) {
    throw new Error('Trade bridge returned an invalid position snapshot.');
  }
  return {
    ...position,
    sourceApp,
    markPrice: value.markPrice,
    floatingProfit: value.floatingProfit,
    margin: value.margin,
  };
}

function parseSharedHistoryDeal(value: unknown, sourceApp: TradeApp): MirroredHistoryDeal {
  const position = parsePositionBase(value);
  if (!isRecord(value)
    || !isFiniteNumber(value.closePrice) || value.closePrice <= 0
    || typeof value.closeTime !== 'number'
    || !Number.isSafeInteger(value.closeTime)
    || !isFiniteNumber(value.profit)
    || (value.reason !== 'manual' && value.reason !== 'sl' && value.reason !== 'tp' && value.reason !== 'bot')) {
    throw new Error('Trade bridge returned an invalid closed trade.');
  }
  return {
    ...position,
    sourceApp,
    closePrice: value.closePrice,
    closeTime: value.closeTime,
    profit: value.profit,
    reason: value.reason,
  };
}

export function createTradeSnapshot(
  account: Pick<AccountState, 'positions' | 'history'>,
  quotes: Quotes,
  updatedAt = Date.now(),
): TradeSnapshot {
  return {
    updatedAt,
    positions: account.positions.slice(0, MAX_SHARED_POSITIONS).map((position) => ({
      ...position,
      markPrice: closingPrice(position, quotes),
      floatingProfit: floatingProfit(position, quotes),
      margin: marginFor(position.symbol, position.lots, quotes[position.symbol].ask, quotes),
    })),
    history: account.history.slice(0, MAX_SHARED_HISTORY),
  };
}

export function parseMirroredTrades(value: unknown, localApp = TRADE_SYNC_APP) {
  if (value === undefined || value === null) return { positions: [], history: [] };
  if (!isRecord(value)) throw new Error('Trade bridge returned an invalid trade snapshot collection.');

  const positions: MirroredPosition[] = [];
  const history: MirroredHistoryDeal[] = [];
  for (const sourceApp of TRADE_APPS) {
    if (sourceApp === localApp || value[sourceApp] === undefined) continue;
    const snapshot = value[sourceApp];
    if (!isRecord(snapshot) || !isFiniteNumber(snapshot.updatedAt)
      || !Array.isArray(snapshot.positions) || snapshot.positions.length > MAX_SHARED_POSITIONS
      || !Array.isArray(snapshot.history) || snapshot.history.length > MAX_SHARED_HISTORY) {
      throw new Error(`Trade bridge returned an invalid ${sourceApp} snapshot.`);
    }
    positions.push(...snapshot.positions.map((position) => parseSharedPosition(position, sourceApp)));
    history.push(...snapshot.history.map((deal) => parseSharedHistoryDeal(deal, sourceApp)));
  }
  return { positions, history };
}

interface SharedTradesState {
  positions: MirroredPosition[];
  history: MirroredHistoryDeal[];
  setFromBridge: (value: unknown) => void;
}

export const useSharedTradesStore = create<SharedTradesState>((set) => ({
  positions: [],
  history: [],
  setFromBridge: (value) => {
    const next = parseMirroredTrades(value);
    set((current) => JSON.stringify(current.positions) === JSON.stringify(next.positions)
      && JSON.stringify(current.history) === JSON.stringify(next.history)
      ? current
      : next);
  },
}));

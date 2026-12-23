import type { SymbolName } from '../types';

export type BotDirection = 'auto' | 'buy' | 'sell';

export interface BotControl {
  enabled: boolean;
  symbol: SymbolName;
  lots: number;
  maxPositions: number;
  direction: BotDirection;
  durationSeconds: number;
  restartId: number;
  updatedAt: number;
}

export const DEFAULT_BOT_CONTROL = {
  enabled: false,
  symbol: 'XAUUSD' as const,
  lots: 0.01,
  maxPositions: 1,
  direction: 'auto' as const,
  durationSeconds: 30,
};

export interface BotRuntime {
  lastHeartbeatAt: number;
  online: boolean;
  uptimeSeconds: number;
  feedStatus: 'simulated' | 'connecting' | 'connected' | 'disconnected';
  marketDataMode: 'mt5' | 'simulated';
  latencyMs: number | null;
  server: string | null;
  availableSymbols: SymbolName[];
  balance: number | null;
  equity: number | null;
  freeMargin: number | null;
  profit: number | null;
  openBotPositions: number;
  stats: { closed: number; wins: number; losses: number; winRate: number | null; profit: number };
}

export interface BotControlSnapshot {
  control: BotControl;
  runner: BotRuntime;
}

export interface BotRuntimeUpdate {
  feedStatus: BotRuntime['feedStatus'];
  marketDataMode: BotRuntime['marketDataMode'];
  latencyMs: number | null;
  server: string | null;
  availableSymbols: SymbolName[];
  balance: number;
  equity: number;
  freeMargin: number;
  profit: number;
  openBotPositions: number;
  stats: BotRuntime['stats'];
}

export type BotControlUpdate = Partial<Pick<BotControl,
  'enabled' | 'symbol' | 'lots' | 'maxPositions' | 'direction' | 'durationSeconds'>> & { restart?: boolean };

const SYMBOLS: SymbolName[] = [
  'XAGUSD', 'XAUUSD', 'XPDUSD', 'XPTUSD', 'XAUEUR', 'XAGEUR',
  'BCHUSD', 'BNBUSD', 'BTCUSD', 'DSHUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'V75',
];

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function bridgeRoot() {
  const configured = process.env.EXPO_PUBLIC_MT5_BRIDGE_URL || 'http://127.0.0.1:4174/api/market';
  return configured.replace(/\/api\/market\/?$/, '').replace(/\/+$/, '');
}

function parseControl(value: unknown): BotControl {
  const record = asRecord(value);
  if (!record
    || typeof record.enabled !== 'boolean'
    || !SYMBOLS.includes(record.symbol as SymbolName)
    || !isFiniteNumber(record.lots) || record.lots < 0.01 || record.lots > 1
    || !Number.isInteger(record.maxPositions) || (record.maxPositions as number) < 1 || (record.maxPositions as number) > 4
    || !['auto', 'buy', 'sell'].includes(String(record.direction))
    || !Number.isInteger(record.durationSeconds) || (record.durationSeconds as number) < 1 || (record.durationSeconds as number) > 60
    || !Number.isInteger(record.restartId) || !isFiniteNumber(record.updatedAt)) {
    throw new Error('Local bot bridge returned invalid control settings.');
  }
  return {
    enabled: record.enabled,
    symbol: record.symbol as SymbolName,
    lots: record.lots,
    maxPositions: record.maxPositions as number,
    direction: record.direction as BotDirection,
    durationSeconds: record.durationSeconds as number,
    restartId: record.restartId as number,
    updatedAt: record.updatedAt,
  };
}

function parseRunner(value: unknown): BotRuntime {
  const record = asRecord(value);
  const stats = asRecord(record?.stats);
  if (!record || !stats
    || !isFiniteNumber(record.lastHeartbeatAt) || typeof record.online !== 'boolean'
    || !isFiniteNumber(record.uptimeSeconds)
    || !['simulated', 'connecting', 'connected', 'disconnected'].includes(String(record.feedStatus))
    || !['mt5', 'simulated'].includes(String(record.marketDataMode))
    || (record.latencyMs !== null && !isFiniteNumber(record.latencyMs))
    || (record.server !== null && typeof record.server !== 'string')
    || !Array.isArray(record.availableSymbols)
    || !record.availableSymbols.every((symbol) => SYMBOLS.includes(symbol as SymbolName))
    || !['balance', 'equity', 'freeMargin', 'profit'].every((key) => record[key] === null || isFiniteNumber(record[key]))
    || !Number.isInteger(record.openBotPositions)
    || !['closed', 'wins', 'losses'].every((key) => Number.isInteger(stats[key]) && (stats[key] as number) >= 0)
    || (stats.winRate !== null && !isFiniteNumber(stats.winRate))
    || !isFiniteNumber(stats.profit)) {
    throw new Error('Local bot bridge returned invalid runner status.');
  }
  const nullableNumber = (field: unknown) => field === null ? null : isFiniteNumber(field) ? field : null;
  return {
    lastHeartbeatAt: record.lastHeartbeatAt,
    online: record.online,
    uptimeSeconds: record.uptimeSeconds,
    feedStatus: record.feedStatus as BotRuntime['feedStatus'],
    marketDataMode: record.marketDataMode as BotRuntime['marketDataMode'],
    latencyMs: nullableNumber(record.latencyMs),
    server: typeof record.server === 'string' ? record.server : null,
    availableSymbols: record.availableSymbols as SymbolName[],
    balance: nullableNumber(record.balance),
    equity: nullableNumber(record.equity),
    freeMargin: nullableNumber(record.freeMargin),
    profit: nullableNumber(record.profit),
    openBotPositions: record.openBotPositions as number,
    stats: {
      closed: stats.closed as number,
      wins: stats.wins as number,
      losses: stats.losses as number,
      winRate: nullableNumber(stats.winRate),
      profit: stats.profit as number,
    },
  };
}

async function request(path: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${bridgeRoot()}${path}`, {
    cache: 'no-store',
    ...init,
    headers,
  });
  const payload: unknown = await response.json();
  const record = asRecord(payload);
  if (!response.ok) {
    throw new Error(typeof record?.error === 'string' ? record.error : `Local bot bridge returned ${response.status}.`);
  }
  return payload;
}

function parseSnapshot(value: unknown): BotControlSnapshot {
  const record = asRecord(value);
  if (!record) throw new Error('Local bot bridge returned an invalid response.');
  return { control: parseControl(record.control), runner: parseRunner(record.runner) };
}

export async function fetchBotControl(): Promise<BotControlSnapshot> {
  return parseSnapshot(await request('/api/bot/control'));
}

export async function updateBotControl(update: BotControlUpdate): Promise<BotControlSnapshot> {
  return parseSnapshot(await request('/api/bot/control', {
    method: 'POST',
    body: JSON.stringify(update),
  }));
}

export async function publishBotRuntime(runtime: BotRuntimeUpdate): Promise<void> {
  await request('/api/bot/status', { method: 'POST', body: JSON.stringify(runtime) });
}

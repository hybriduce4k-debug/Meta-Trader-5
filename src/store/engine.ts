// Pure trading and market logic: no React Native imports, so it can be unit tested in Node.
import type {
  AccountState, AlertDirection, Candle, CloseReason, JournalEntry, Order, OrderType, PendingType,
  Position, PriceAlert, Quotes, Side, SymbolName, SymbolTick,
} from '../types';
import { INITIAL_DEPOSIT, INSTRUMENTS, ACCOUNT, TIMEFRAMES } from '../utils/instruments';
import { accountSummary, closingPrice, marginFor, profitAt, point, round } from '../utils/math';
import { formatMoney } from '../utils/format';

export const CANDLE_COUNT = 140;
const JOURNAL_LIMIT = 300;
const MESSAGE_LIMIT = 100;

export const ORDER_LABELS: Record<OrderType, string> = {
  market: 'Market Execution',
  buy_limit: 'Buy Limit',
  sell_limit: 'Sell Limit',
  buy_stop: 'Buy Stop',
  sell_stop: 'Sell Stop',
  buy_stop_limit: 'Buy Stop Limit',
  sell_stop_limit: 'Sell Stop Limit',
};

// ---------- market ----------

export function gaussian(random: () => number = Math.random) {
  const u = Math.max(random(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

export function makeTick(symbol: SymbolName, bid: number, now: number): SymbolTick {
  const { digits, spreadPoints } = INSTRUMENTS[symbol];
  const b = round(bid, digits);
  return { symbol, bid: b, ask: round(b + spreadPoints * point(symbol), digits), high: b, low: b, direction: 'up', time: now };
}

/** One step of driftless geometric Brownian motion. */
export function nextTick(prev: SymbolTick, now: number, random: () => number = Math.random): SymbolTick {
  const { digits, volatility } = INSTRUMENTS[prev.symbol];
  const raw = prev.bid * Math.exp(volatility * gaussian(random));
  const next = makeTick(prev.symbol, raw, now);
  const newDay = new Date(prev.time).toDateString() !== new Date(now).toDateString();
  return {
    ...next,
    high: newDay ? next.bid : Math.max(prev.high, next.bid),
    low: newDay ? next.bid : Math.min(prev.low, next.bid),
    direction: next.bid > prev.bid ? 'up' : next.bid < prev.bid ? 'down' : prev.direction,
  };
}

/** Synthesises past candles that finish exactly at `lastPrice`. */
export function seedCandles(
  symbol: SymbolName, interval: number, lastPrice: number, now: number,
  random: () => number = Math.random,
): Candle[] {
  const { volatility, digits } = INSTRUMENTS[symbol];
  const sigma = volatility * Math.sqrt(interval / 800);
  const candles: Candle[] = [];
  let close = lastPrice;
  let time = Math.floor(now / interval) * interval;
  for (let i = 0; i < CANDLE_COUNT; i += 1) {
    const open = close * Math.exp(-sigma * gaussian(random));
    const wick = () => Math.abs(gaussian(random)) * sigma * 0.5 * close;
    candles.push({
      time,
      open: round(open, digits),
      close: round(close, digits),
      high: round(Math.max(open, close) + wick(), digits),
      low: round(Math.min(open, close) - wick(), digits),
    });
    close = open;
    time -= interval;
  }
  return candles.reverse();
}

export function updateCandles(candles: Candle[], price: number, interval: number, now: number): Candle[] {
  const bucket = Math.floor(now / interval) * interval;
  const last = candles[candles.length - 1];
  if (last && last.time >= bucket) {
    const updated = { ...last, close: price, high: Math.max(last.high, price), low: Math.min(last.low, price) };
    return [...candles.slice(0, -1), updated];
  }
  const open = last ? last.close : price;
  const fresh = { time: bucket, open, close: price, high: Math.max(open, price), low: Math.min(open, price) };
  return [...candles, fresh].slice(-CANDLE_COUNT);
}

export const timeframeEntries = Object.entries(TIMEFRAMES) as [keyof typeof TIMEFRAMES, number][];

// ---------- account ----------

function log(state: AccountState, time: number, source: JournalEntry['source'], text: string): AccountState {
  const entry = { id: state.nextId, time, source, text };
  return { ...state, nextId: state.nextId + 1, journal: [entry, ...state.journal].slice(0, JOURNAL_LIMIT) };
}

function notify(state: AccountState, time: number, title: string, body: string): AccountState {
  const message = { id: state.nextId, time, title, body, read: false };
  return { ...state, nextId: state.nextId + 1, messages: [message, ...state.messages].slice(0, MESSAGE_LIMIT) };
}

export function initialAccount(now: number): AccountState {
  let state: AccountState = {
    balance: INITIAL_DEPOSIT, positions: [], orders: [], history: [], journal: [], messages: [], nextId: 1024,
    alerts: [],
  };
  state = notify(state, now, `Welcome to ${ACCOUNT.server}`,
    `Your simulated account ${ACCOUNT.id} is ready with a virtual deposit of ${formatMoney(INITIAL_DEPOSIT)} USD. No real money is involved.`);
  return log(state, now, 'System', `demo account ${ACCOUNT.id} created`);
}

export type Result = { ok: true; state: AccountState } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });

function checkLots(lots: number): string | null {
  if (!Number.isFinite(lots) || lots < 0.01 || lots > 100) return 'Volume must be between 0.01 and 100 lots';
  if (Math.abs(lots * 100 - Math.round(lots * 100)) > 1e-6) return 'Volume step is 0.01 lots';
  return null;
}

/** SL must be on the losing side of `reference`, TP on the winning side. */
function checkStops(side: Side, reference: number, sl?: number, tp?: number): string | null {
  const dir = side === 'buy' ? 1 : -1;
  if (sl !== undefined && (reference - sl) * dir <= 0) return `Invalid S/L: must be ${side === 'buy' ? 'below' : 'above'} ${reference}`;
  if (tp !== undefined && (tp - reference) * dir <= 0) return `Invalid T/P: must be ${side === 'buy' ? 'above' : 'below'} ${reference}`;
  return null;
}

export const sideOf = (type: PendingType): Side => (type.startsWith('buy') ? 'buy' : 'sell');

function addPosition(
  state: AccountState, quotes: Quotes, id: number, symbol: SymbolName, side: Side, lots: number,
  now: number, sl?: number, tp?: number,
): Result {
  const price = side === 'buy' ? quotes[symbol].ask : quotes[symbol].bid;
  const { freeMargin } = accountSummary(state.balance, state.positions, quotes);
  if (marginFor(symbol, lots, price) > freeMargin) return fail('Not enough money');
  const position: Position = { id, symbol, side, lots, openPrice: price, openTime: now, sl, tp, swap: 0, commission: 0 };
  let next: AccountState = { ...state, positions: [...state.positions, position] };
  const text = `#${id} ${side} ${lots.toFixed(2)} ${symbol} at ${price.toFixed(INSTRUMENTS[symbol].digits)}`;
  next = log(next, now, 'Trades', `position opened: ${text}`);
  return { ok: true, state: notify(next, now, `Order #${id} Executed`, text) };
}

export interface OrderRequest {
  symbol: SymbolName;
  lots: number;
  sl?: number;
  tp?: number;
}

export interface PriceAlertRequest {
  symbol: SymbolName;
  direction: AlertDirection;
  price: number;
}

export interface PendingOrderRequest extends OrderRequest {
  type: PendingType;
  price: number;
  limitPrice?: number;
}

export function createPriceAlert(
  state: AccountState, quotes: Quotes, req: PriceAlertRequest, now: number,
): Result {
  if (!Number.isFinite(req.price) || req.price <= 0) return fail('Enter a valid alert price');
  const { digits } = INSTRUMENTS[req.symbol];
  const price = round(req.price, digits);
  const bid = quotes[req.symbol].bid;
  if (req.direction === 'above' && price <= bid) return fail(`Above price must be greater than ${bid.toFixed(digits)}`);
  if (req.direction === 'below' && price >= bid) return fail(`Below price must be less than ${bid.toFixed(digits)}`);
  const alert: PriceAlert = { id: state.nextId, symbol: req.symbol, direction: req.direction, price, createdTime: now };
  const next = { ...state, nextId: state.nextId + 1, alerts: [...state.alerts, alert] };
  return { ok: true, state: log(next, now, 'System', `price alert set: ${req.symbol} ${req.direction} ${price.toFixed(digits)}`) };
}

export function removePriceAlert(state: AccountState, id: number): AccountState {
  return { ...state, alerts: state.alerts.filter((alert) => alert.id !== id) };
}

export function processPriceAlerts(state: AccountState, quotes: Quotes, now: number): AccountState {
  const triggered = state.alerts.filter((alert) =>
    alert.direction === 'above' ? quotes[alert.symbol].bid >= alert.price : quotes[alert.symbol].bid <= alert.price,
  );
  if (triggered.length === 0) return state;
  const triggeredIds = new Set(triggered.map((alert) => alert.id));
  let nextId = state.nextId;
  const messages = triggered.map((alert) => ({
    id: nextId++,
    time: now,
    title: `${alert.symbol} price alert`,
    body: `${alert.symbol} moved ${alert.direction} ${alert.price.toFixed(INSTRUMENTS[alert.symbol].digits)}`,
    read: false,
  }));
  return {
    ...state,
    alerts: state.alerts.filter((alert) => !triggeredIds.has(alert.id)),
    messages: [...messages, ...state.messages].slice(0, MESSAGE_LIMIT),
    nextId,
  };
}

export function openMarket(state: AccountState, quotes: Quotes, req: OrderRequest & { side: Side }, now: number): Result {
  const quote = quotes[req.symbol];
  // Stops are checked against the price the position would close at.
  const error = checkLots(req.lots) ?? checkStops(req.side, req.side === 'buy' ? quote.bid : quote.ask, req.sl, req.tp);
  if (error) return fail(error);
  const id = state.nextId;
  return addPosition({ ...state, nextId: id + 1 }, quotes, id, req.symbol, req.side, req.lots, now, req.sl, req.tp);
}

function pendingOrderError(quotes: Quotes, req: PendingOrderRequest): string | null {
  const { bid, ask } = quotes[req.symbol];
  const stopLimit = req.type === 'buy_stop_limit' || req.type === 'sell_stop_limit';
  const valid = {
    buy_limit: req.price < ask,
    sell_limit: req.price > bid,
    buy_stop: req.price > ask,
    sell_stop: req.price < bid,
    buy_stop_limit: req.price > ask && req.limitPrice !== undefined && req.limitPrice < req.price,
    sell_stop_limit: req.price < bid && req.limitPrice !== undefined && req.limitPrice > req.price,
  }[req.type];
  return checkLots(req.lots)
    ?? (stopLimit && (!Number.isFinite(req.limitPrice) || (req.limitPrice ?? 0) <= 0) ? 'Enter a valid stop limit price' : null)
    ?? (valid ? null : `Invalid price for ${ORDER_LABELS[req.type]}`)
    ?? checkStops(sideOf(req.type), stopLimit ? req.limitPrice! : req.price, req.sl, req.tp);
}

export function placePending(state: AccountState, quotes: Quotes, req: PendingOrderRequest, now: number): Result {
  const error = pendingOrderError(quotes, req);
  if (error) return fail(error);
  const order: Order = { ...req, id: state.nextId, createdTime: now };
  const next = { ...state, nextId: state.nextId + 1, orders: [...state.orders, order] };
  return { ok: true, state: log(next, now, 'Trades', `order placed: #${order.id} ${ORDER_LABELS[req.type]} ${req.lots.toFixed(2)} ${req.symbol} at ${req.price}`) };
}

export function modifyPendingOrder(
  state: AccountState, quotes: Quotes, id: number, req: Omit<PendingOrderRequest, 'symbol'>, now: number,
): Result {
  const order = state.orders.find((candidate) => candidate.id === id);
  if (!order) return fail('Pending order not found');
  const request: PendingOrderRequest = { ...req, symbol: order.symbol };
  const error = pendingOrderError(quotes, request);
  if (error) return fail(error);
  const updated: Order = { ...order, ...request };
  const next = { ...state, orders: state.orders.map((candidate) => candidate.id === id ? updated : candidate) };
  const detail = request.limitPrice === undefined
    ? `at ${request.price}`
    : `stop ${request.price}, limit ${request.limitPrice}`;
  return { ok: true, state: log(next, now, 'Trades', `pending order modified: #${id} ${ORDER_LABELS[request.type]} ${request.lots.toFixed(2)} ${request.symbol} ${detail}`) };
}

export function closePosition(
  state: AccountState, quotes: Quotes, id: number, now: number, reason: CloseReason = 'manual',
): Result {
  const position = state.positions.find((p) => p.id === id);
  if (!position) return fail('Position not found');
  const closePrice = closingPrice(position, quotes);
  const profit = round(profitAt(position.symbol, position.side, position.lots, position.openPrice, closePrice, quotes), 2);
  let next: AccountState = {
    ...state,
    balance: round(state.balance + profit + position.swap + position.commission, 2),
    positions: state.positions.filter((p) => p.id !== id),
    history: [{ ...position, closePrice, closeTime: now, profit, reason }, ...state.history],
  };
  const tag = reason === 'manual' ? 'position closed' : reason === 'sl' ? 'stop loss triggered' : 'take profit triggered';
  const text = `#${id} ${position.side} ${position.lots.toFixed(2)} ${position.symbol}, profit ${formatMoney(profit)} USD`;
  next = log(next, now, 'Trades', `${tag}: ${text}`);
  return { ok: true, state: reason === 'manual' ? next : notify(next, now, `Order #${id} closed by ${reason === 'sl' ? 'S/L' : 'T/P'}`, text) };
}

export function modifyPosition(
  state: AccountState, quotes: Quotes, id: number, sl: number | undefined, tp: number | undefined, now: number,
): Result {
  const position = state.positions.find((p) => p.id === id);
  if (!position) return fail('Position not found');
  const error = checkStops(position.side, closingPrice(position, quotes), sl, tp);
  if (error) return fail(error);
  const next = { ...state, positions: state.positions.map((p) => (p.id === id ? { ...p, sl, tp } : p)) };
  return { ok: true, state: log(next, now, 'Trades', `position modified: #${id} S/L ${sl ?? '-'} T/P ${tp ?? '-'}`) };
}

export function cancelOrder(state: AccountState, id: number, now: number): AccountState {
  if (!state.orders.some((o) => o.id === id)) return state;
  return log({ ...state, orders: state.orders.filter((o) => o.id !== id) }, now, 'Trades', `order cancelled: #${id}`);
}

/** Runs on every tick: fills pending orders, then applies S/L and T/P. Returns the same object if nothing happened. */
export function processTick(state: AccountState, quotes: Quotes, now: number): AccountState {
  let next = state;

  for (const order of state.orders) {
    const { bid, ask } = quotes[order.symbol];
    const hit = {
      buy_limit: ask <= order.price,
      sell_limit: bid >= order.price,
      buy_stop: ask >= order.price,
      sell_stop: bid <= order.price,
      buy_stop_limit: ask >= order.price,
      sell_stop_limit: bid <= order.price,
    }[order.type];
    if (!hit) continue;
    if (order.type === 'buy_stop_limit' || order.type === 'sell_stop_limit') {
      if (!Number.isFinite(order.limitPrice) || order.limitPrice === undefined) {
        const without = { ...next, orders: next.orders.filter((o) => o.id !== order.id) };
        next = log(without, now, 'Trades', `order #${order.id} rejected: Stop Limit Price is missing`);
        continue;
      }
      const type: PendingType = order.type === 'buy_stop_limit' ? 'buy_limit' : 'sell_limit';
      const limitOrder: Order = { ...order, type, price: order.limitPrice, limitPrice: undefined };
      next = log(
        { ...next, orders: next.orders.map((o) => o.id === order.id ? limitOrder : o) },
        now,
        'Trades',
        `stop-limit order #${order.id} triggered; ${ORDER_LABELS[type]} placed at ${order.limitPrice}`,
      );
      continue;
    }
    const without = { ...next, orders: next.orders.filter((o) => o.id !== order.id) };
    const result = addPosition(without, quotes, order.id, order.symbol, sideOf(order.type), order.lots, now, order.sl, order.tp);
    next = result.ok ? result.state : log(without, now, 'Trades', `order #${order.id} rejected: ${result.error}`);
  }

  for (const p of next.positions) {
    const price = closingPrice(p, quotes);
    const dir = p.side === 'buy' ? 1 : -1;
    const reason: CloseReason | null =
      p.sl !== undefined && (price - p.sl) * dir <= 0 ? 'sl'
        : p.tp !== undefined && (price - p.tp) * dir >= 0 ? 'tp'
          : null;
    if (!reason) continue;
    const result = closePosition(next, quotes, p.id, now, reason);
    if (result.ok) next = result.state;
  }

  return next;
}

export const addJournal = log;

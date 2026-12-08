import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cancelOrder, closePosition, createPriceAlert, initialAccount, makeTick, modifyPosition, nextTick, openMarket,
  modifyPendingOrder, placePending, processPriceAlerts, processTick, seedCandles, timeframeEntries, updateCandles, CANDLE_COUNT, type Result,
} from '../src/store/engine';
import type { AccountState, Quotes, SymbolName } from '../src/types';
import { formatMoney, splitPrice } from '../src/utils/format';
import { atr, bollinger, macd, rsi } from '../src/utils/indicators';
import { ADDED_SYMBOLS, INSTRUMENTS, SYMBOLS, TIMEFRAMES, upgradeWatchlist } from '../src/utils/instruments';
import { accountSummary, marginFor, profitAt } from '../src/utils/math';

const market = (overrides: Partial<Record<SymbolName, number>> = {}) =>
  Object.fromEntries(SYMBOLS.map((s) => [s, makeTick(s, overrides[s] ?? INSTRUMENTS[s].startPrice, 0)])) as Quotes;
const ok = (r: Result): AccountState => {
  if (!r.ok) assert.fail(r.error);
  return r.state;
};
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);

test('P&L and margin', () => {
  near(profitAt('EURUSD', 'buy', 0.1, 1.16, 1.161), 10);
  near(profitAt('EURUSD', 'sell', 0.1, 1.16, 1.161), -10);
  near(profitAt('USDJPY', 'buy', 1, 155, 156), 100000 / 156);
  near(profitAt('XAUUSD', 'buy', 0.1, 4200, 4210), 100);
  near(marginFor('EURUSD', 0.1, 1.16), 23.2);
  near(marginFor('USDJPY', 0.1, 155), 20);
});

test('added metal and crypto symbols include EUR-to-USD conversion', () => {
  assert.deepEqual(ADDED_SYMBOLS, ['XAGUSD', 'XPDUSD', 'XPTUSD', 'XAUEUR', 'XAGEUR', 'BCHUSD', 'BNBUSD', 'DSHUSD']);
  assert.deepEqual(upgradeWatchlist(['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'BTCUSD', 'V75']), SYMBOLS);
  assert.deepEqual(upgradeWatchlist(['GBPUSD']), ['GBPUSD', ...ADDED_SYMBOLS]);
  const quotes = market({ EURUSD: 1.2 });
  near(profitAt('XAUEUR', 'buy', 0.1, 3900, 3910, quotes), 120);
  near(marginFor('XAUEUR', 0.1, 3900, quotes), (0.1 * 100 * 3900 / 500) * quotes.EURUSD.ask);

  const opened = ok(openMarket(initialAccount(0), quotes, { symbol: 'XAUEUR', side: 'buy', lots: 0.1 }, 1));
  assert.equal(opened.positions[0].symbol, 'XAUEUR');
});

test('market buy fills at ask, closes at bid, updates balance and history', () => {
  let s = ok(openMarket(initialAccount(0), market(), { symbol: 'EURUSD', side: 'buy', lots: 0.1 }, 1));
  assert.equal(s.positions[0].openPrice, 1.16012);
  const quotes = market({ EURUSD: 1.16112 });
  near(accountSummary(s.balance, s.positions, quotes).equity, 10010);
  s = ok(closePosition(s, quotes, s.positions[0].id, 2));
  assert.equal(s.balance, 10010);
  assert.equal(s.positions.length, 0);
  assert.equal(s.history[0].profit, 10);
});

test('S/L and T/P trigger on the closing price', () => {
  const open = (side: 'buy' | 'sell', sl: number, tp: number) =>
    ok(openMarket(initialAccount(0), market(), { symbol: 'EURUSD', side, lots: 0.1, sl, tp }, 1));
  const buy = open('buy', 1.159, 1.162);
  assert.equal(processTick(buy, market({ EURUSD: 1.16 }), 2), buy);
  assert.equal(processTick(buy, market({ EURUSD: 1.1589 }), 2).history[0].reason, 'sl');
  assert.equal(processTick(buy, market({ EURUSD: 1.1621 }), 2).history[0].reason, 'tp');
  const sell = open('sell', 1.162, 1.159);
  assert.equal(processTick(sell, market({ EURUSD: 1.1619 }), 2).history[0].reason, 'sl'); // ask 1.16202
  assert.equal(processTick(sell, market({ EURUSD: 1.1588 }), 2).history[0].reason, 'tp');
});

test('all four pending types trigger only when crossed', () => {
  const cases = [
    ['buy_limit', 1.159, 1.1588, 'buy'],
    ['sell_limit', 1.161, 1.1611, 'sell'],
    ['buy_stop', 1.161, 1.161, 'buy'],
    ['sell_stop', 1.159, 1.1589, 'sell'],
  ] as const;
  for (const [type, price, trigger, side] of cases) {
    const s = ok(placePending(initialAccount(0), market(), { symbol: 'EURUSD', type, price, lots: 0.1 }, 1));
    assert.equal(processTick(s, market(), 2), s, type);
    const filled = processTick(s, market({ EURUSD: trigger }), 3);
    assert.equal(filled.orders.length, 0, type);
    assert.equal(filled.positions[0].side, side, type);
    assert.equal(filled.positions[0].id, s.orders[0].id, type);
  }
});

test('stop-limit order places a limit order on trigger and fills only at its limit', () => {
  const pending = ok(placePending(initialAccount(0), market(), {
    symbol: 'EURUSD', type: 'buy_stop_limit', price: 1.161, limitPrice: 1.1605, lots: 0.1,
  }, 1));
  const triggered = processTick(pending, market({ EURUSD: 1.161 }), 2);
  assert.equal(triggered.orders.length, 1);
  assert.equal(triggered.orders[0].type, 'buy_limit');
  assert.equal(triggered.orders[0].price, 1.1605);
  assert.equal(triggered.positions.length, 0);

  const filled = processTick(triggered, market({ EURUSD: 1.1603 }), 3);
  assert.equal(filled.orders.length, 0);
  assert.equal(filled.positions[0].side, 'buy');
  assert.equal(filled.positions[0].openPrice, 1.16042);
});

test('pending orders can be modified without changing their order ID', () => {
  const quotes = market();
  const pending = ok(placePending(initialAccount(0), quotes, {
    symbol: 'EURUSD', type: 'buy_limit', price: 1.15, lots: 0.1,
  }, 1));
  const id = pending.orders[0].id;
  const modified = ok(modifyPendingOrder(pending, quotes, id, {
    type: 'buy_stop_limit', price: 1.161, limitPrice: 1.1605, lots: 0.2,
  }, 2));
  assert.equal(modified.orders[0].id, id);
  assert.equal(modified.orders[0].type, 'buy_stop_limit');
  assert.equal(modified.orders[0].limitPrice, 1.1605);
  assert.equal(modifyPendingOrder(modified, quotes, id, {
    type: 'buy_stop_limit', price: 1.161, limitPrice: 1.162, lots: 0.2,
  }, 3).ok, false);
});

test('invalid requests are rejected', () => {
  const s = initialAccount(0);
  const q = market();
  const base = { symbol: 'EURUSD', side: 'buy', lots: 0.1 } as const;
  assert.equal(openMarket(s, q, { ...base, lots: 0 }, 1).ok, false);
  assert.equal(openMarket(s, q, { ...base, lots: 0.015 }, 1).ok, false);
  assert.equal(openMarket(s, q, { ...base, sl: 1.17 }, 1).ok, false);
  assert.equal(openMarket(s, q, { ...base, tp: 1.15 }, 1).ok, false);
  assert.equal(openMarket(s, q, { symbol: 'BTCUSD', side: 'buy', lots: 100 }, 1).ok, false);
  assert.equal(placePending(s, q, { symbol: 'EURUSD', type: 'buy_limit', price: 1.17, lots: 0.1 }, 1).ok, false);
  assert.equal(placePending(s, q, { symbol: 'EURUSD', type: 'buy_stop_limit', price: 1.161, limitPrice: 1.162, lots: 0.1 }, 1).ok, false);
});

test('modify and cancel', () => {
  let s = ok(openMarket(initialAccount(0), market(), { symbol: 'EURUSD', side: 'buy', lots: 0.1 }, 1));
  s = ok(modifyPosition(s, market(), s.positions[0].id, 1.15, 1.17, 2));
  assert.equal(s.positions[0].sl, 1.15);
  s = ok(placePending(s, market(), { symbol: 'EURUSD', type: 'buy_limit', price: 1.1, lots: 0.1 }, 3));
  assert.equal(cancelOrder(s, s.orders[0].id, 4).orders.length, 0);
  const ids = [...s.journal, ...s.messages].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('ticks and candles stay consistent', () => {
  let tick = makeTick('V75', 100000, Date.now());
  let candles = seedCandles('V75', 60_000, tick.bid, tick.time);
  assert.equal(candles.length, CANDLE_COUNT);
  assert.equal(candles.at(-1)!.close, tick.bid);
  for (let i = 0; i < 1000; i += 1) {
    tick = nextTick(tick, tick.time + 800);
    candles = updateCandles(candles, tick.bid, 60_000, tick.time);
    assert.ok(tick.ask > tick.bid && tick.high >= tick.bid && tick.low <= tick.bid);
  }
  assert.equal(candles.length, CANDLE_COUNT);
  assert.ok(candles.every((c) => c.high >= Math.max(c.open, c.close) && c.low <= Math.min(c.open, c.close)));
});

test('mobile chart exposes the nine standard timeframes', () => {
  assert.deepEqual(timeframeEntries.map(([timeframe]) => timeframe), ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1', 'MN1']);
  assert.equal(TIMEFRAMES.M30, 30 * 60_000);
  assert.equal(TIMEFRAMES.W1, 7 * 24 * 60 * 60_000);
  assert.equal(TIMEFRAMES.MN1, 30 * 24 * 60 * 60_000);
});

test('expanded chart indicators return aligned values and handle flat or short series', () => {
  const bands = bollinger([1, 2, 3], 3, 2);
  assert.equal(bands.middle[1], null);
  near(bands.middle[2]!, 2);
  near(bands.upper[2]!, 2 + 2 * Math.sqrt(2 / 3));
  near(bands.lower[2]!, 2 - 2 * Math.sqrt(2 / 3));

  assert.equal(rsi([1, 2, 3], 14).every((value) => value === null), true);
  assert.equal(rsi([1, 2, 3, 4], 2)[2], 100);
  assert.equal(rsi([5, 5, 5], 2)[2], 50);

  const series = Array.from({ length: 40 }, (_, index) => index);
  const result = macd(series);
  assert.equal(result.line[24], null);
  assert.notEqual(result.line[25], null);
  assert.equal(result.signal[32], null);
  assert.notEqual(result.signal[33], null);
  near(result.histogram[33]!, result.line[33]! - result.signal[33]!);

  const candles = [0, 1, 2, 3].map((index) => ({
    time: index, open: index + 1, high: index + 2, low: index, close: index + 1,
  }));
  assert.deepEqual(atr(candles, 2).slice(0, 2), [null, null]);
  near(atr(candles, 2)[2]!, 2);
  near(atr(candles, 2)[3]!, 2);
});

test('price alerts validate direction and notify once when crossed', () => {
  const quotes = market();
  const initial = initialAccount(0);
  const created = createPriceAlert(initial, quotes, { symbol: 'EURUSD', direction: 'above', price: 1.161 }, 1);
  const account = ok(created);
  assert.equal(account.alerts.length, 1);
  assert.equal(createPriceAlert(account, quotes, { symbol: 'EURUSD', direction: 'above', price: 1.16 }, 2).ok, false);

  const beforeThreshold = processPriceAlerts(account, market({ EURUSD: 1.1605 }), 3);
  assert.equal(beforeThreshold, account);
  const triggered = processPriceAlerts(account, market({ EURUSD: 1.161 }), 4);
  assert.equal(triggered.alerts.length, 0);
  assert.equal(triggered.messages[0].title, 'EURUSD price alert');
  assert.equal(triggered.messages[0].read, false);
  assert.equal(processPriceAlerts(triggered, market({ EURUSD: 1.162 }), 5), triggered);
});

test('formatting', () => {
  assert.deepEqual(splitPrice(1.16042, 5), { lead: '1.16', big: '04', pipette: '2' });
  assert.deepEqual(splitPrice(155.123, 3), { lead: '155.', big: '12', pipette: '3' });
  assert.deepEqual(splitPrice(4200.55, 2), { lead: '4200.', big: '55', pipette: '' });
  assert.equal(formatMoney(10000), '10 000.00');
  assert.equal(formatMoney(-1234.5), '-1 234.50');
});

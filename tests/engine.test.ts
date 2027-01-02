import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cancelOrder, closePosition, initialAccount, makeTick, modifyPosition, nextTick, openMarket,
  placePending, processTick, seedCandles, setStartingBalance, updateCandles, CANDLE_COUNT, type Result,
} from '../src/store/engine';
import type { AccountState, Quotes, SymbolName } from '../src/types';
import { formatMoney, parseStartingBalance, splitPrice } from '../src/utils/format';
import { shouldRestoreTradexBalance } from '../src/store/demoBalanceSync';
import {
  createDemoBotOrder,
  DEMO_BOT_CONFIG,
  getDemoBotSettlementPrice,
  getDemoBotSettlementProfitUsd,
  getDemoBotSignal,
  isDemoBotDailyLossLimitReached,
  normalizeDemoBotDuration,
  summarizeDemoBotHistory,
} from '../src/store/demoBot';
import { ADDED_SYMBOLS, INSTRUMENTS, SYMBOLS, upgradeWatchlist } from '../src/utils/instruments';
import { accountSummary, floatingProfit, marginFor, profitAt } from '../src/utils/math';

const market = (overrides: Partial<Record<SymbolName, number>> = {}) =>
  Object.fromEntries(SYMBOLS.map((s) => [s, makeTick(s, overrides[s] ?? INSTRUMENTS[s].startPrice, 0)])) as Quotes;
const ok = (r: Result): AccountState => {
  if (!r.ok) assert.fail(r.error);
  return r.state;
};
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);

test('TradeX balance sync keeps the newer persisted balance', () => {
  assert.equal(shouldRestoreTradexBalance(0, 100, true), true);
  assert.equal(shouldRestoreTradexBalance(200, 100, true), false);
  assert.equal(shouldRestoreTradexBalance(0, undefined, true), true);
  assert.equal(shouldRestoreTradexBalance(0, 100, false), false);
});

test('starting balance input validates USD amounts to cents', () => {
  assert.equal(parseStartingBalance('2500.75'), 2500.75);
  assert.equal(parseStartingBalance('2500,75'), 2500.75);
  assert.equal(parseStartingBalance('.50'), undefined);
  assert.equal(parseStartingBalance('1.234'), undefined);
  assert.equal(parseStartingBalance('1e3'), undefined);
  assert.equal(parseStartingBalance('1000000001'), undefined);
});

test('setting a starting balance clears open activity and preserves closed history', () => {
  assert.equal(initialAccount(0, 2500.75).balance, 2500.75);
  const quotes = market();
  const firstPosition = ok(openMarket(initialAccount(0), quotes, { symbol: 'EURUSD', side: 'buy', lots: 0.1 }, 1));
  const closed = ok(closePosition(firstPosition, quotes, firstPosition.positions[0].id, 2));
  const withPosition = ok(openMarket(closed, quotes, { symbol: 'EURUSD', side: 'buy', lots: 0.1 }, 3));
  const withOrder = ok(placePending(
    withPosition,
    quotes,
    { symbol: 'EURUSD', type: 'buy_limit', price: 1.15, lots: 0.1 },
    4,
  ));
  const updated = ok(setStartingBalance(withOrder, 2500.75, 5));

  assert.equal(updated.balance, 2500.75);
  assert.deepEqual(updated.positions, []);
  assert.deepEqual(updated.orders, []);
  assert.deepEqual(updated.history, closed.history);
  assert.match(updated.journal[0].text, /2 500\.75/);
  assert.equal(setStartingBalance(withOrder, 0.5, 6).ok, false);
  assert.equal(setStartingBalance(withOrder, 1_000_000_001, 6).ok, false);
});

test('P&L and margin', () => {
  near(profitAt('EURUSD', 'buy', 0.1, 1.16, 1.161), 10);
  near(profitAt('EURUSD', 'sell', 0.1, 1.16, 1.161), -10);
  near(profitAt('USDJPY', 'buy', 1, 155, 156), 100000 / 156);
  const jpyQuotes = market({ USDJPY: 156 });
  near(profitAt('USDJPY', 'buy', 1, 155, 156, jpyQuotes), 100000 / jpyQuotes.USDJPY.ask);
  near(profitAt('XAUUSD', 'buy', 0.1, 4200, 4210), 100);
  near(marginFor('EURUSD', 0.1, 1.16), 23.2);
  near(marginFor('USDJPY', 0.1, 155), 20);
});

test('margin is recalculated from current instrument quotes and currency conversion', () => {
  const initialQuotes = market();
  const opened = ok(openMarket(initialAccount(0), initialQuotes, { symbol: 'EURUSD', side: 'buy', lots: 0.1 }, 1));
  const initialMargin = accountSummary(opened.balance, opened.positions, initialQuotes).margin;
  const repricedQuotes = market({ EURUSD: 1.26 });
  const repricedMargin = accountSummary(opened.balance, opened.positions, repricedQuotes).margin;
  assert.ok(repricedMargin > initialMargin);

  const euroQuotedMargin = marginFor('XAUEUR', 0.1, 3900, market({ EURUSD: 1.2 }));
  near(euroQuotedMargin, (0.1 * 100 * 3900 / 500) * market({ EURUSD: 1.2 }).EURUSD.ask);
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
  const initial = initialAccount(0);
  assert.equal(initial.balance, 500);
  let s = ok(openMarket(initial, market(), { symbol: 'EURUSD', side: 'buy', lots: 0.1 }, 1));
  assert.equal(s.positions[0].openPrice, 1.16012);
  const quotes = market({ EURUSD: 1.16112 });
  near(accountSummary(s.balance, s.positions, quotes).equity, 510);
  s = ok(closePosition(s, quotes, s.positions[0].id, 2));
  assert.equal(s.balance, 510);
  assert.equal(s.positions.length, 0);
  assert.equal(s.history[0].profit, 10);
});

test('all bot floating P/L follows the same market-price math as manual positions', () => {
  const quotes = market();
  const initial = initialAccount(0);
  const manual = ok(openMarket(initial, quotes, { symbol: 'XAUUSD', side: 'buy', lots: 0.01 }, 1));
  const bot = ok(openMarket(initial, quotes, {
    symbol: 'XAUUSD', side: 'buy', lots: 0.01, demoBot: true, demoBotCloseAt: 10,
  }, 1));
  const liveBot = ok(openMarket(initial, quotes, {
    symbol: 'XAUUSD', side: 'buy', lots: 0.01, demoBot: true, demoBotMarketDriven: true, demoBotCloseAt: 10,
  }, 1));
  const fallingQuotes = market({ XAUUSD: quotes.XAUUSD.bid - 1 });
  assert.ok(floatingProfit(manual.positions[0], fallingQuotes) < 0);
  assert.equal(floatingProfit(bot.positions[0], fallingQuotes), floatingProfit(manual.positions[0], fallingQuotes));
  assert.ok(floatingProfit(liveBot.positions[0], fallingQuotes) < 0);
});

test('bot orders use the shared symbol and lot configuration', () => {
  const order = createDemoBotOrder('sell', 10_000, true, 'EURUSD', 0.1);

  assert.equal(order.symbol, 'EURUSD');
  assert.equal(order.lots, 0.1);
  assert.equal(getDemoBotSettlementPrice('buy', 1.1, 0.3, 'EURUSD', 0.1), 1.10003);
});

test('demo bot signals and closes with small price-derived simulated wins or losses', () => {
  assert.equal(DEMO_BOT_CONFIG.maxOpenPositions, 1);
  assert.equal(getDemoBotSettlementProfitUsd(() => 0), -0.25);
  assert.equal(getDemoBotSettlementProfitUsd(() => 0.5), 0.01);
  assert.equal(getDemoBotSettlementProfitUsd(() => 0.99999), 0.25);

  const rising = [...Array(6).fill(4200), ...Array(6).fill(4200.2)];
  const falling = [...rising].reverse();
  assert.equal(getDemoBotSignal(rising.slice(0, -1)), null);
  assert.equal(getDemoBotSignal(Array(DEMO_BOT_CONFIG.lookbackTicks).fill(4200)), null);
  assert.equal(getDemoBotSignal(rising), 'buy');
  assert.equal(getDemoBotSignal(falling), 'sell');

  const quotes = market();
  const request = createDemoBotOrder('buy', 11);
  assert.equal(request.lots, 0.01);
  assert.equal(request.demoBot, true);
  assert.equal(request.demoBotCloseAt, 11);
  assert.equal(request.sl, undefined);
  assert.equal(request.tp, undefined);
  assert.equal(createDemoBotOrder('buy', 11, true).demoBotMarketDriven, true);

  const initial = initialAccount(0);
  for (const [side, desiredProfit] of [['buy', 0.17], ['sell', -0.23]] as const) {
    const position = ok(openMarket(initial, quotes, createDemoBotOrder(side, 11), 1)).positions[0];
    const closePrice = getDemoBotSettlementPrice(side, position.openPrice, desiredProfit);
    const quote = quotes.XAUUSD;
    const spread = quote.ask - quote.bid;
    const settlementQuotes = {
      ...quotes,
      XAUUSD: side === 'buy'
        ? { ...quote, bid: closePrice, ask: closePrice + spread }
        : { ...quote, bid: closePrice - spread, ask: closePrice },
    };
    const closed = ok(closePosition(
      { ...initial, positions: [position] },
      settlementQuotes,
      position.id,
      12,
      'bot',
    ));
    assert.equal(closed.history[0].demoBot, true);
    assert.equal(closed.history[0].reason, 'bot');
    assert.equal(closed.history[0].profit, desiredProfit);
    assert.equal(closed.balance, 500 + desiredProfit);
  }
});

test('demo bot random results stay small, allow losses, and retain duration and daily stops', () => {
  assert.deepEqual(summarizeDemoBotHistory([
    ...Array.from({ length: 4 }, () => ({ demoBot: true, profit: 0.12 })),
    { demoBot: true, profit: -1 },
    { demoBot: false, profit: 100 },
  ]), { closed: 5, wins: 4, losses: 1, winRate: 80, profit: -0.52 });
  assert.equal(summarizeDemoBotHistory([]).winRate, null);
  assert.equal(normalizeDemoBotDuration(1), 1);
  assert.equal(normalizeDemoBotDuration(20.6), 21);
  assert.equal(normalizeDemoBotDuration(0), 1);
  assert.equal(normalizeDemoBotDuration(61), 60);
  assert.equal(normalizeDemoBotDuration(Number.NaN), DEMO_BOT_CONFIG.defaultDurationSeconds);
  assert.equal(isDemoBotDailyLossLimitReached(10_000, 9_900), true);
  assert.equal(isDemoBotDailyLossLimitReached(10_000, 9_900.01), false);
  assert.equal(isDemoBotDailyLossLimitReached(0, -1), false);

  for (const side of ['buy', 'sell'] as const) {
    const quotes = market();
    const opened = ok(openMarket(initialAccount(0), quotes, createDemoBotOrder(side, 11), 1));
    const closePrice = getDemoBotSettlementPrice(side, opened.positions[0].openPrice, 0.2);
    const settlementQuotes = {
      ...quotes,
      XAUUSD: { ...quotes.XAUUSD, bid: closePrice, ask: closePrice },
    };
    const closed = ok(closePosition(opened, settlementQuotes, opened.positions[0].id, 12, 'bot'));
    assert.equal(closed.history[0].demoBot, true);
    assert.equal(closed.history[0].reason, 'bot');
    assert.equal(closed.history[0].profit, 0.2);
    assert.equal(closed.balance, 500.2);
  }
});

test('randomized USDJPY bot settlements include spread and convert back to USD', () => {
  const quotes = market();
  for (const [side, desiredProfit] of [['buy', 0.25], ['sell', -0.25]] as const) {
    const position = ok(openMarket(
      initialAccount(0),
      quotes,
      createDemoBotOrder(side, 11, false, 'USDJPY'),
      1,
    )).positions[0];
    const closePrice = getDemoBotSettlementPrice(
      side, position.openPrice, desiredProfit, 'USDJPY', position.lots, quotes,
    );
    const quote = quotes.USDJPY;
    const spread = quote.ask - quote.bid;
    const settlementQuotes = {
      ...quotes,
      USDJPY: side === 'buy'
        ? { ...quote, bid: closePrice, ask: closePrice + spread }
        : { ...quote, bid: closePrice - spread, ask: closePrice },
    };
    const actualProfit = profitAt(
      'USDJPY',
      side,
      position.lots,
      position.openPrice,
      side === 'buy' ? settlementQuotes.USDJPY.bid : settlementQuotes.USDJPY.ask,
      settlementQuotes,
    );
    assert.ok(Math.abs(actualProfit - desiredProfit) < 0.01, `${actualProfit} != ${desiredProfit}`);
  }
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

test('formatting', () => {
  assert.deepEqual(splitPrice(1.16042, 5), { lead: '1.16', big: '04', pipette: '2' });
  assert.deepEqual(splitPrice(155.123, 3), { lead: '155.', big: '12', pipette: '3' });
  assert.deepEqual(splitPrice(4200.55, 2), { lead: '4200.', big: '55', pipette: '' });
  assert.equal(formatMoney(10000), '10 000.00');
  assert.equal(formatMoney(-1234.5), '-1 234.50');
});

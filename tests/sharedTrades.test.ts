import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMirroredTrades, TRADE_SYNC_APP } from '../src/store/sharedTrades';
import type { HistoryDeal, Position } from '../src/types';

const position: Position = {
  id: 21,
  symbol: 'EURUSD',
  side: 'buy',
  lots: 0.1,
  openPrice: 1.08,
  openTime: 1_700_000_000_000,
  swap: 0,
  commission: 0,
};

const historyDeal: HistoryDeal = {
  ...position,
  closePrice: 1.081,
  closeTime: 1_700_000_001_000,
  profit: 10,
  reason: 'manual',
};

function snapshot() {
  return {
    updatedAt: 1_700_000_001_000,
    positions: [{
      ...position, markPrice: 1.081, floatingProfit: 10, margin: 108,
      sourceSymbol: 'R_100', contractType: 'CALL', stake: 10,
    }],
    history: [{
      ...historyDeal, sourceSymbol: 'R_100', contractType: 'CALL', stake: 10,
    }],
  };
}

test('shared-trade parser returns only the other app read-only data', () => {
  const otherApp = TRADE_SYNC_APP === 'piplab' ? 'deriv' : 'piplab';
  const parsed = parseMirroredTrades({
    [TRADE_SYNC_APP]: snapshot(),
    [otherApp]: snapshot(),
  });

  assert.deepEqual(parsed.positions.map(({ sourceApp, id }) => ({ sourceApp, id })), [
    { sourceApp: otherApp, id: position.id },
  ]);
  assert.deepEqual(parsed.history.map(({ sourceApp, id }) => ({ sourceApp, id })), [
    { sourceApp: otherApp, id: historyDeal.id },
  ]);
  assert.equal(parsed.positions[0].sourceSymbol, 'R_100');
  assert.equal(parsed.history[0].stake, 10);
});

test('shared-trade parser rejects malformed snapshots instead of hiding corruption', () => {
  const otherApp = TRADE_SYNC_APP === 'piplab' ? 'deriv' : 'piplab';
  const invalid = snapshot();
  invalid.positions[0].id = Number.MAX_SAFE_INTEGER + 1;

  assert.throws(
    () => parseMirroredTrades({ [otherApp]: invalid }),
    /invalid position/,
  );
});

test('shared-trade parser accepts timed bot settlements in history', () => {
  const otherApp = TRADE_SYNC_APP === 'piplab' ? 'deriv' : 'piplab';
  const botSnapshot = snapshot();
  botSnapshot.history[0].reason = 'bot';
  const parsed = parseMirroredTrades({ [otherApp]: botSnapshot });

  assert.equal(parsed.history[0].reason, 'bot');
});

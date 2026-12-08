import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useMarketStore } from '../store/useMarketStore';
import { useTradingStore } from '../store/useTradingStore';
import { useUiStore } from '../store/useUiStore';
import { tabular, useColors } from '../theme';
import type { SymbolName } from '../types';
import { INSTRUMENTS } from '../utils/instruments';
import { point } from '../utils/math';
import { afterSheetCloses, Sheet, SheetItem } from './ui';

export const openOrder = (symbol: SymbolName, orderId?: number) => router.push({
  pathname: '/order',
  params: { symbol, ...(orderId === undefined ? {} : { orderId: String(orderId) }) },
});
export function openChart(symbol: SymbolName) {
  useUiStore.getState().setChartSymbol(symbol);
  router.navigate('/charts');
}

export function OrderActionSheet({
  symbol,
  onClose,
  onCreateAlert,
}: {
  symbol: SymbolName | null;
  onClose: () => void;
  onCreateAlert: (symbol: SymbolName) => void;
}) {
  const [properties, setProperties] = useState<SymbolName | null>(null);
  const advanced = useTradingStore((s) => s.advancedQuotes);
  const toggle = useTradingStore((s) => s.toggleAdvanced);
  const run = (action: () => void) => { onClose(); afterSheetCloses(action); };

  return (
    <>
      <Sheet visible={symbol !== null} onClose={onClose} title={symbol ?? ''}>
        {symbol && (
          <>
            <SheetItem icon="add-circle-outline" label="New Order" onPress={() => run(() => openOrder(symbol))} />
            <SheetItem icon="stats-chart-outline" label="Chart" onPress={() => run(() => openChart(symbol))} />
            <SheetItem icon="notifications-outline" label="Set Price Alert" onPress={() => run(() => onCreateAlert(symbol))} />
            <SheetItem icon="information-circle-outline" label="Properties" onPress={() => run(() => setProperties(symbol))} />
            <SheetItem icon="list-outline" label={advanced ? 'Simple View Mode' : 'Advanced View Mode'} onPress={() => run(toggle)} />
          </>
        )}
      </Sheet>
      <Properties symbol={properties} onClose={() => setProperties(null)} />
    </>
  );
}

function Properties({ symbol, onClose }: { symbol: SymbolName | null; onClose: () => void }) {
  const c = useColors();
  const quote = useMarketStore((s) => (symbol ? s.quotes[symbol] : undefined));
  const info = symbol ? INSTRUMENTS[symbol] : null;
  const rows: [string, string][] = info && quote ? [
    ['Description', info.description],
    ['Digits', String(info.digits)],
    ['Contract size', String(info.contractSize)],
    ['Spread (points)', String(info.spreadPoints)],
    ['Tick size', point(info.symbol).toFixed(info.digits)],
    ['Quote currency', info.quote],
    ['Bid / Ask', `${quote.bid.toFixed(info.digits)} / ${quote.ask.toFixed(info.digits)}`],
    ['Volume min / step', '0.01 / 0.01'],
  ] : [];
  return (
    <Sheet visible={symbol !== null} onClose={onClose} title={`${symbol ?? ''} properties`}>
      {rows.map(([k, v]) => (
        <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 12, gap: 12 }}>
          <Text style={{ color: c.muted }}>{k}</Text>
          <Text style={[tabular, { color: c.text, flexShrink: 1, textAlign: 'right' }]}>{v}</Text>
        </View>
      ))}
    </Sheet>
  );
}

import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Empty, Screen, Sheet, SheetItem, TopBar } from '../components/ui';
import { useTradingStore } from '../store/useTradingStore';
import { tabular, useColors } from '../theme';
import type { SymbolName } from '../types';
import { formatDateTime, formatMoney } from '../utils/format';
import { INITIAL_DEPOSIT, INSTRUMENTS, SYMBOLS } from '../utils/instruments';

const PERIODS = ['Today', 'Last Week', 'All'] as const;
type Period = (typeof PERIODS)[number];

function since(period: Period) {
  const midnight = new Date().setHours(0, 0, 0, 0);
  if (period === 'Today') return midnight;
  if (period === 'Last Week') return midnight - 7 * 86_400_000;
  return 0;
}

export function HistoryScreen() {
  const c = useColors();
  const history = useTradingStore((s) => s.history);
  const balance = useTradingStore((s) => s.balance);
  const [period, setPeriod] = useState<Period>('All');
  const [symbol, setSymbol] = useState<SymbolName | null>(null);
  const [picking, setPicking] = useState(false);

  const from = since(period);
  const deals = history.filter((d) => d.closeTime >= from && (!symbol || d.symbol === symbol));
  const sum = (key: 'profit' | 'swap' | 'commission') => deals.reduce((total, d) => total + d[key], 0);
  const summary: [string, number][] = [
    ['Profit', sum('profit')],
    ['Deposit', INITIAL_DEPOSIT],
    ['Swap', sum('swap')],
    ['Commission', sum('commission')],
    ['Balance', balance],
  ];

  return (
    <Screen>
      <TopBar
        title="History"
        right={
          <Pressable onPress={() => setPicking(true)} style={{ padding: 8 }} accessibilityLabel="Symbol filter">
            <Text style={{ color: c.accent, fontWeight: '700' }}>{symbol ?? 'All symbols'}</Text>
          </Pressable>
        }
      />
      <View style={[styles.periods, { borderColor: c.border }]}>
        {PERIODS.map((p) => (
          <Pressable key={p} onPress={() => setPeriod(p)} style={[styles.period, p === period && { borderBottomColor: c.accent }]}>
            <Text style={{ color: p === period ? c.accent : c.muted, fontSize: 12, fontWeight: '600' }}>{p}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ backgroundColor: c.bg2, paddingHorizontal: 16, paddingVertical: 8 }}>
        {summary.map(([label, value]) => (
          <View key={label} style={styles.line}>
            <Text style={{ color: c.text, fontWeight: '600' }}>{label}:</Text>
            <Text style={[tabular, { color: c.text, fontWeight: '600' }]}>{formatMoney(value)}</Text>
          </View>
        ))}
      </View>
      <FlatList
        data={deals}
        keyExtractor={(d) => String(d.id)}
        ListEmptyComponent={<Empty text="No closed trades for this filter." />}
        renderItem={({ item: d }) => {
          const { digits } = INSTRUMENTS[d.symbol];
          return (
            <View style={[styles.row, { borderColor: c.border }]}>
              <View style={styles.line}>
                <Text style={{ color: c.text, fontWeight: '700' }}>
                  {d.symbol}, <Text style={{ color: d.side === 'buy' ? c.accent : c.down }}>{d.side} {d.lots.toFixed(2)}</Text>
                </Text>
                <Text style={[tabular, { color: c.muted, fontSize: 12 }]}>{formatDateTime(d.closeTime)}</Text>
              </View>
              <View style={styles.line}>
                <Text style={[tabular, { color: c.muted }]}>
                  {d.openPrice.toFixed(digits)} → {d.closePrice.toFixed(digits)}{d.reason === 'manual' ? '' : `  [${d.reason}]`}
                </Text>
                <Text style={[tabular, { fontWeight: '800', color: d.profit < 0 ? c.down : c.up }]}>{formatMoney(d.profit)}</Text>
              </View>
            </View>
          );
        }}
      />
      <Sheet visible={picking} onClose={() => setPicking(false)} title="Filter by symbol">
        {[null, ...SYMBOLS].map((s) => (
          <SheetItem key={s ?? 'all'} label={s ?? 'All symbols'} checked={s === symbol} onPress={() => { setSymbol(s); setPicking(false); }} />
        ))}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  periods: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  period: { flex: 1, alignItems: 'center', paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  line: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 1 },
  row: { paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
});

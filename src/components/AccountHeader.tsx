import { View } from 'react-native';
import { Text } from './AppText';
import { useMarketStore } from '../store/useMarketStore';
import { useTradingStore } from '../store/useTradingStore';
import { fontFamily, tabular, useColors } from '../theme';
import { formatMoney } from '../utils/format';
import { accountSummary } from '../utils/math';

export function AccountHeader() {
  const c = useColors();
  const balance = useTradingStore((s) => s.balance);
  const positions = useTradingStore((s) => s.positions);
  const quotes = useMarketStore((s) => s.quotes);
  const a = accountSummary(balance, positions, quotes);
  const level = a.marginLevel;
  const background = level !== null && level < 50 ? c.danger : level !== null && level < 100 ? c.warn : c.bg2;
  const rows: [string, string][] = [
    ['Balance:', formatMoney(a.balance)],
    ['Equity:', formatMoney(a.equity)],
    ['Margin:', formatMoney(a.margin)],
    ['Free Margin:', formatMoney(a.freeMargin)],
    ['Margin Level (%):', level === null ? '—' : formatMoney(level)],
  ];
  return (
    <View style={{ backgroundColor: background, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderColor: c.border }}>
      <Text style={[tabular, { fontFamily: fontFamily.regular, textAlign: 'center', fontSize: 22, marginBottom: 4, color: a.profit < 0 ? c.down : a.profit > 0 ? c.up : c.muted }]}>
        {a.profit > 0 ? '+' : ''}{formatMoney(a.profit)} USD
      </Text>
      {rows.map(([label, value]) => (
        <View key={label} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
          <Text style={{ color: c.text, fontFamily: fontFamily.regular }}>{label}</Text>
          <Text style={[tabular, { color: c.text, fontFamily: fontFamily.regular }]}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

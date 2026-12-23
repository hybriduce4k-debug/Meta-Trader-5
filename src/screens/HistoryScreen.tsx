import { RobotoCondensed_400Regular, RobotoCondensed_700Bold, useFonts } from '@expo-google-fonts/roboto-condensed';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../components/AppText';
import { Empty, IconButton, Screen, Sheet, SheetItem } from '../components/ui';
import { useTradingStore } from '../store/useTradingStore';
import { useUiStore } from '../store/useUiStore';
import { tabular, useColors } from '../theme';
import type { SymbolName } from '../types';
import { formatDateTime, formatMoney } from '../utils/format';
import { INITIAL_DEPOSIT, INSTRUMENTS, SYMBOLS } from '../utils/instruments';
import { summarizeDemoBotHistory } from '../store/demoBot';

const PERIODS = ['Today', 'Last Week', 'All'] as const;
type Period = (typeof PERIODS)[number];

function since(period: Period) {
  const midnight = new Date().setHours(0, 0, 0, 0);
  if (period === 'Today') return midnight;
  if (period === 'Last Week') return midnight - 7 * 86_400_000;
  return 0;
}

function formatPrice(price: number, digits: number) {
  return price.toFixed(digits).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function HistoryScreen() {
  const c = useColors();
  const [fontsLoaded, fontError] = useFonts({ RobotoCondensed_400Regular, RobotoCondensed_700Bold });
  if (fontError) throw fontError;

  const history = useTradingStore((s) => s.history);
  const balance = useTradingStore((s) => s.balance);
  const setDrawer = useUiStore((s) => s.setDrawer);
  const [period, setPeriod] = useState<Period>('All');
  const [symbol, setSymbol] = useState<SymbolName | null>(null);
  const [picking, setPicking] = useState(false);
  const [oldestFirst, setOldestFirst] = useState(false);

  const from = since(period);
  const filteredDeals = useMemo(
    () => history.filter((deal) => deal.closeTime >= from && (!symbol || deal.symbol === symbol)),
    [history, from, symbol],
  );
  const botSummary = useMemo(() => summarizeDemoBotHistory(filteredDeals), [filteredDeals]);
  const botWinRate = botSummary.winRate === null ? '—' : `${botSummary.winRate.toFixed(0)}%`;
  const deals = useMemo(
    () => [...filteredDeals].sort((a, b) => oldestFirst ? a.closeTime - b.closeTime : b.closeTime - a.closeTime),
    [filteredDeals, oldestFirst],
  );
  const sum = (key: 'profit' | 'swap' | 'commission') => filteredDeals.reduce((total, deal) => total + deal[key], 0);
  const summary: [string, number][] = [
    ['Profit', sum('profit')],
    ['Deposit', INITIAL_DEPOSIT],
    ['Swap', sum('swap')],
    ['Commission', sum('commission')],
    ['Balance', balance],
  ];

  const resetFilters = () => {
    setPeriod('All');
    setSymbol(null);
    setOldestFirst(false);
  };

  if (!fontsLoaded) {
    return (
      <Screen>
        <View style={styles.loading}>
          <ActivityIndicator color={c.accent} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={[styles.header, { backgroundColor: c.bg2, borderColor: c.border }]}>
        <IconButton icon="menu" label="Open menu" onPress={() => setDrawer(true)} />
        <View style={styles.heading}>
          <Text style={[styles.headingTitle, { color: c.text }]}>History</Text>
          <Pressable onPress={() => setPicking(true)} accessibilityRole="button" accessibilityLabel="Choose history symbol">
            <Text style={[styles.headingSubtitle, { color: c.muted }]}>{symbol ?? 'All symbols'}</Text>
          </Pressable>
        </View>
        <Pressable
          onPress={resetFilters}
          accessibilityRole="button"
          accessibilityLabel="Reset history filters"
          style={styles.iconButton}
        >
          <Ionicons name="sync-outline" size={23} color={c.text} />
          <Text style={[styles.currencyMark, { color: c.text, backgroundColor: c.bg2 }]}>$</Text>
        </Pressable>
        <IconButton
          icon="swap-vertical-outline"
          label={oldestFirst ? 'Sort newest first' : 'Sort oldest first'}
          color={oldestFirst ? c.accent : c.text}
          onPress={() => setOldestFirst((value) => !value)}
        />
        <IconButton icon="calendar-outline" label="Filter history by date and symbol" onPress={() => setPicking(true)} />
      </View>

      <View style={[styles.summary, { backgroundColor: c.bg2 }]}>
        {summary.map(([label, value]) => (
          <View key={label} style={styles.summaryLine}>
            <Text style={[styles.summaryLabel, { color: c.text }]}>{label}:</Text>
            <View style={[styles.leader, { borderColor: c.muted }]} />
            <Text style={[styles.summaryValue, tabular, { color: value < 0 ? c.down : c.text }]}>{formatMoney(value)}</Text>
          </View>
        ))}
      </View>

      <View
        accessibilityLabel={`Synthetic auto bot: ${botSummary.closed} closed, ${botSummary.wins} wins, ${botSummary.losses} losses, recorded win rate ${botSummary.winRate === null ? 'not available' : `${botSummary.winRate.toFixed(0)} percent`}, profit ${formatMoney(botSummary.profit)} dollars`}
        style={[styles.botSummary, { backgroundColor: c.bg2, borderColor: c.border }]}
      >
        <View style={styles.botSummaryHeader}>
          <Text style={[styles.botSummaryTitle, { color: c.text }]}>Auto bot · guaranteed-profit simulation</Text>
          <Text style={[styles.botSummaryProfit, tabular, { color: botSummary.profit < 0 ? c.down : c.up }]}>
            {formatMoney(botSummary.profit)} USD
          </Text>
        </View>
        <Text style={[styles.botSummaryDetail, { color: c.muted }]}>
          {botSummary.closed === 0
            ? 'No closed bot trades in the current filters.'
            : `${botSummary.closed} closed · ${botSummary.wins} wins · ${botSummary.losses} losses · ${botWinRate} recorded win rate`}
        </Text>
        <Text style={[styles.botSummaryDetail, { color: c.muted }]}>
          Bot trades settle for a simulated $0.25 profit; open bot P/L never shows a loss. Manual trades remain market-based.
        </Text>
      </View>

      <FlatList
        data={deals}
        keyExtractor={(deal) => String(deal.id)}
        ListEmptyComponent={<Empty text="No closed trades for this filter." />}
        renderItem={({ item: deal }) => {
          const { digits } = INSTRUMENTS[deal.symbol];
          const profitColor = deal.profit < 0 ? '#C62828' : '#1679B8';
          const directionColor = deal.side === 'buy' ? '#1679B8' : '#C62828';
          const reasonLabel = deal.demoBot
            ? `SIM BOT ${deal.profit > 0 ? 'WIN' : 'LOSS'} · ${deal.reason.toUpperCase()}`
            : deal.reason === 'manual' ? '' : deal.reason.toUpperCase();
          return (
            <View
              accessibilityLabel={`${deal.symbol} ${deal.side} ${deal.lots} lots, closed ${formatDateTime(deal.closeTime)}, profit ${formatMoney(deal.profit)}${deal.demoBot ? `, synthetic demo bot ${deal.profit > 0 ? 'win' : 'loss'}` : deal.reason === 'manual' ? '' : `, ${deal.reason}`}`}
              style={[styles.dealRow, { borderColor: c.border, backgroundColor: c.bg }]}
            >
              <View style={[styles.directionStripe, { backgroundColor: deal.profit < 0 ? '#EF4444' : '#16A34A' }]} />
              <View style={styles.dealContent}>
                <View style={styles.dealTopLine}>
                  <Text numberOfLines={1} style={[styles.dealTitle, { color: c.text }]}>
                    {deal.symbol} <Text style={{ color: directionColor }}>{deal.side} {Number(deal.lots.toFixed(2))}</Text>
                  </Text>
                  <Text style={[styles.profit, tabular, { color: profitColor }]}>{formatMoney(deal.profit)}</Text>
                </View>
                <View style={styles.dealBottomLine}>
                  <Text numberOfLines={1} style={[styles.dealDetail, tabular, { color: c.muted }]}>
                    {formatPrice(deal.openPrice, digits)} → {formatPrice(deal.closePrice, digits)}
                    {reasonLabel ? ` · ${reasonLabel}` : ''}
                  </Text>
                  <Text style={[styles.date, tabular, { color: c.muted }]}>{formatDateTime(deal.closeTime)}</Text>
                </View>
              </View>
            </View>
          );
        }}
      />

      <Sheet visible={picking} onClose={() => setPicking(false)} title="History filters">
        <Text style={[styles.filterHeading, { color: c.muted }]}>Date range</Text>
        {PERIODS.map((value) => (
          <SheetItem
            key={value}
            label={value}
            checked={value === period}
            onPress={() => { setPeriod(value); setPicking(false); }}
          />
        ))}
        <Text style={[styles.filterHeading, { color: c.muted }]}>Symbol</Text>
        {[null, ...SYMBOLS].map((value) => (
          <SheetItem
            key={value ?? 'all'}
            label={value ?? 'All symbols'}
            checked={value === symbol}
            onPress={() => { setSymbol(value); setPicking(false); }}
          />
        ))}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  heading: { flex: 1, marginLeft: 6 },
  headingTitle: { fontFamily: 'RobotoCondensed_700Bold', fontSize: 17, lineHeight: 20 },
  headingSubtitle: { fontFamily: 'RobotoCondensed_400Regular', fontSize: 20, lineHeight: 23 },
  iconButton: { width: 39, height: 44, alignItems: 'center', justifyContent: 'center' },
  currencyMark: { position: 'absolute', fontSize: 11, fontWeight: '700', paddingHorizontal: 2 },
  summary: { paddingHorizontal: 16, paddingVertical: 6 },
  summaryLine: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7 },
  botSummary: { marginHorizontal: 12, marginTop: 8, marginBottom: 4, padding: 10, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, gap: 3 },
  botSummaryHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  botSummaryTitle: { fontFamily: 'RobotoCondensed_700Bold', fontSize: 17 },
  botSummaryProfit: { fontFamily: 'RobotoCondensed_700Bold', fontSize: 16 },
  botSummaryDetail: { fontFamily: 'RobotoCondensed_400Regular', fontSize: 14, lineHeight: 18 },
  summaryLabel: { fontFamily: 'RobotoCondensed_700Bold', fontSize: 19 },
  leader: { flex: 1, height: 1, borderBottomWidth: 2, borderStyle: 'dotted', marginTop: 7 },
  summaryValue: { fontFamily: 'RobotoCondensed_700Bold', fontSize: 19, textAlign: 'right' },
  dealRow: { minHeight: 92, flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, paddingRight: 12 },
  directionStripe: { width: 6, marginRight: 10 },
  dealContent: { flex: 1, justifyContent: 'center', paddingVertical: 10 },
  dealTopLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  dealTitle: { flex: 1, fontFamily: 'RobotoCondensed_700Bold', fontSize: 21, lineHeight: 25 },
  profit: { fontFamily: 'RobotoCondensed_700Bold', fontSize: 23 },
  dealBottomLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 },
  dealDetail: { flex: 1, fontFamily: 'RobotoCondensed_400Regular', fontSize: 17, lineHeight: 20 },
  date: { fontFamily: 'RobotoCondensed_400Regular', fontSize: 15, lineHeight: 19 },
  filterHeading: { fontFamily: 'RobotoCondensed_700Bold', fontSize: 15, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4, textTransform: 'uppercase' },
});

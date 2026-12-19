import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Text } from '../components/AppText';
import { Button, Screen, Sheet, SheetItem, TopBar } from '../components/ui';
import { useTradingStore } from '../store/useTradingStore';
import { tabular, useColors } from '../theme';
import { formatDateTime } from '../utils/format';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

export function JournalScreen() {
  const c = useColors();
  const journal = useTradingStore((s) => s.journal);
  return (
    <Screen>
      <TopBar title="Journal" onBack={goBack} />
      <FlatList
        data={journal}
        keyExtractor={(e) => String(e.id)}
        renderItem={({ item }) => (
          <View style={[styles.row, { borderColor: c.border }]}>
            <Text style={[tabular, { color: c.muted, fontSize: 11 }]}>{formatDateTime(item.time)}</Text>
            <Text style={{ color: c.text }}><Text style={{ fontWeight: '700' }}>{item.source}: </Text>{item.text}</Text>
          </View>
        )}
      />
    </Screen>
  );
}

const NEWS = [
  ['How spreads work', 'The spread is the gap between bid and ask. A new position starts slightly negative by that amount.'],
  ['Margin and leverage', 'Leverage lowers the margin needed to open a trade, but profit and loss still apply to the full position size.'],
  ['Stop Loss and Take Profit', 'These close a position automatically when the price reaches your level.'],
  ['About these prices', 'Every price in this app is randomly generated. It does not reflect any real market.'],
];

export function NewsScreen() {
  const c = useColors();
  return (
    <Screen>
      <TopBar title="News" subtitle="Practice notes — not live market news" onBack={goBack} />
      <ScrollView>
        {NEWS.map(([title, body]) => (
          <View key={title} style={[styles.row, { borderColor: c.border }]}>
            <Text style={{ color: c.text, fontWeight: '700' }}>{title}</Text>
            <Text style={{ color: c.muted }}>{body}</Text>
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

export function SettingsScreen() {
  const c = useColors();
  const dark = useTradingStore((s) => s.dark);
  const toggleDark = useTradingStore((s) => s.toggleDark);
  const reset = useTradingStore((s) => s.resetAccount);
  const [confirming, setConfirming] = useState(false);
  return (
    <Screen>
      <TopBar title="Settings" onBack={goBack} />
      <View style={[styles.row, styles.toggle, { borderColor: c.border }]}>
        <Text style={{ color: c.text, fontSize: 16 }}>Dark Mode</Text>
        <Switch value={dark} onValueChange={toggleDark} accessibilityLabel="Dark mode" />
      </View>
      <Button label="Reset Demo Account ($10,000)" color={c.down} onPress={() => setConfirming(true)} />
      <Sheet visible={confirming} onClose={() => setConfirming(false)} title="Reset the demo account?">
        <SheetItem label="Reset: erase positions, orders, history and logs" color={c.down} onPress={() => { reset(); setConfirming(false); }} />
        <SheetItem label="Cancel" onPress={() => setConfirming(false)} />
      </Sheet>
    </Screen>
  );
}

const GUIDE_SECTIONS = [
  ['Quotes', 'Choose an instrument and tap its quote to open the available trading actions.'],
  ['Charts', 'Select a symbol and timeframe, then use the chart controls to explore indicators and drawing tools.'],
  ['Trade', 'Review open positions and pending orders. Position actions let you modify or close a trade.'],
  ['History', 'Review closed trades, sort by time, and filter by date range or symbol.'],
  ['Mailbox and Journal', 'Mailbox contains simulator messages; Journal records local account and trading events.'],
];

export function UserGuideScreen() {
  const c = useColors();
  return (
    <Screen>
      <TopBar title="User guide" subtitle="Using the PipLab simulator" onBack={goBack} />
      <ScrollView>
        {GUIDE_SECTIONS.map(([title, body]) => (
          <View key={title} style={[styles.row, { borderColor: c.border }]}>
            <Text style={{ color: c.text, fontWeight: '700' }}>{title}</Text>
            <Text style={{ color: c.muted }}>{body}</Text>
          </View>
        ))}
        <View style={[styles.row, { borderColor: c.border }]}>
          <Text style={{ color: c.text, fontWeight: '700' }}>Demo account</Text>
          <Text style={{ color: c.muted }}>
            Prices, balances, orders, and trade history in this app are simulated. No live broker account or real-money trading is connected.
          </Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

export function AboutScreen() {
  const c = useColors();
  return (
    <Screen>
      <TopBar title="About" subtitle="PipLab · Trading simulator" onBack={goBack} />
      <View style={[styles.row, { borderColor: c.border }]}>
        <Text style={{ color: c.text, fontWeight: '700' }}>PipLab</Text>
        <Text style={{ color: c.muted }}>
          An MT5-inspired mobile trading simulator for learning and practice.
        </Text>
        <Text style={{ color: c.muted }}>
          Market prices and account activity are generated locally for demonstration and do not represent real markets or a connected broker.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, gap: 2 },
  toggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});

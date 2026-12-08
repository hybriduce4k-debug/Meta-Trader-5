import { memo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { OrderActionSheet } from '../components/OrderActionSheet';
import { PriceAlertSheet } from '../components/PriceAlertSheet';
import { SplitPriceText } from '../components/SplitPriceText';
import { Empty, IconButton, Screen, Sheet, SheetItem, TopBar } from '../components/ui';
import { useMarketStore } from '../store/useMarketStore';
import { useTradingStore } from '../store/useTradingStore';
import { tabular, useColors } from '../theme';
import type { SymbolName } from '../types';
import { formatTime } from '../utils/format';
import { INSTRUMENTS, SYMBOLS } from '../utils/instruments';

const QuoteRow = memo(function QuoteRow({ symbol, onPress }: { symbol: SymbolName; onPress: (s: SymbolName) => void }) {
  const c = useColors();
  const q = useMarketStore((s) => s.quotes[symbol]);
  const advanced = useTradingStore((s) => s.advancedQuotes);
  const { digits, spreadPoints } = INSTRUMENTS[symbol];
  const color = q.direction === 'up' ? c.up : c.down;
  const small = [tabular, { color: c.muted, fontSize: 11 }];
  return (
    <Pressable onPress={() => onPress(symbol)} style={[styles.row, { borderColor: c.border }]}>
      <View style={{ flex: 1 }}>
        {advanced && <Text style={small}>{formatTime(q.time)}  spread: {spreadPoints}</Text>}
        <Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>{symbol}</Text>
        {advanced && <Text style={small} numberOfLines={2}>L: {q.low.toFixed(digits)}  H: {q.high.toFixed(digits)}</Text>}
      </View>
      <View style={styles.price}><SplitPriceText price={q.bid} digits={digits} color={color} scale={advanced ? 1 : 0.85} /></View>
      <View style={styles.price}><SplitPriceText price={q.ask} digits={digits} color={color} scale={advanced ? 1 : 0.85} /></View>
    </Pressable>
  );
});

export function QuotesScreen() {
  const c = useColors();
  const watchlist = useTradingStore((s) => s.watchlist);
  const alerts = useTradingStore((s) => s.alerts);
  const toggleSymbol = useTradingStore((s) => s.toggleSymbol);
  const moveSymbol = useTradingStore((s) => s.moveSymbol);
  const removePriceAlert = useTradingStore((s) => s.removePriceAlert);
  const [selected, setSelected] = useState<SymbolName | null>(null);
  const [alertSymbol, setAlertSymbol] = useState<SymbolName | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [managingAlerts, setManagingAlerts] = useState(false);

  return (
    <Screen>
      <TopBar
        title="Quotes"
        right={
          <>
            <IconButton icon="add" label="Add or remove symbols" onPress={() => setAdding(true)} />
            <IconButton icon="notifications-outline" label="Price alerts" onPress={() => setManagingAlerts(true)} />
            <IconButton icon={editing ? 'checkmark' : 'pencil'} label="Edit watchlist" onPress={() => setEditing(!editing)} />
          </>
        }
      />
      <FlatList
        data={watchlist}
        keyExtractor={(s) => s}
        ListEmptyComponent={<Empty text="No symbols. Tap + to add one." />}
        renderItem={({ item }) => editing ? (
          <View style={[styles.row, { borderColor: c.border }]}>
            <Text style={{ flex: 1, color: c.text, fontSize: 17, fontWeight: '700' }}>{item}</Text>
            <IconButton icon="arrow-up" label={`Move ${item} up`} onPress={() => moveSymbol(item, -1)} />
            <IconButton icon="arrow-down" label={`Move ${item} down`} onPress={() => moveSymbol(item, 1)} />
            <IconButton icon="trash-outline" label={`Remove ${item}`} color={c.down} onPress={() => toggleSymbol(item)} />
          </View>
        ) : <QuoteRow symbol={item} onPress={setSelected} />}
      />
      <OrderActionSheet
        symbol={selected}
        onClose={() => setSelected(null)}
        onCreateAlert={setAlertSymbol}
      />
      <PriceAlertSheet symbol={alertSymbol} onClose={() => setAlertSymbol(null)} />
      <Sheet visible={adding} onClose={() => setAdding(false)} title="Symbols">
        {SYMBOLS.map((s) => (
          <SheetItem key={s} label={`${s} — ${INSTRUMENTS[s].description}`} checked={watchlist.includes(s)} onPress={() => toggleSymbol(s)} />
        ))}
      </Sheet>
      <Sheet visible={managingAlerts} onClose={() => setManagingAlerts(false)} title="Price alerts">
        {alerts.length === 0
          ? <Empty text="No active price alerts. Tap a quote and choose Set Price Alert." />
          : alerts.map((alert) => (
            <View key={alert.id} style={[styles.alertRow, { borderColor: c.border }]}>
              <Text style={[tabular, { color: c.text, flex: 1 }]}>
                {alert.symbol} {alert.direction} {alert.price.toFixed(INSTRUMENTS[alert.symbol].digits)}
              </Text>
              <IconButton icon="trash-outline" label={`Remove ${alert.symbol} alert`} color={c.down} onPress={() => removePriceAlert(alert.id)} />
            </View>
          ))}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  price: { width: 100, alignItems: 'flex-end' },
  alertRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, borderBottomWidth: StyleSheet.hairlineWidth },
});

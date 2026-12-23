import { memo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/AppText';
import { OrderActionSheet } from '../components/OrderActionSheet';
import { SplitPriceText } from '../components/SplitPriceText';
import { Empty, IconButton, Screen, Sheet, SheetItem, TopBar } from '../components/ui';
import { useMarketStore } from '../store/useMarketStore';
import { useTradingStore } from '../store/useTradingStore';
import { tabular, useColors } from '../theme';
import type { SymbolName } from '../types';
import { formatTime } from '../utils/format';
import { point } from '../utils/math';
import { INSTRUMENTS, SYMBOLS } from '../utils/instruments';

const QuoteRow = memo(function QuoteRow({ symbol, onPress }: { symbol: SymbolName; onPress: (s: SymbolName) => void }) {
  const c = useColors();
  const q = useMarketStore((s) => s.quotes[symbol]);
  const live = useTradingStore((s) => s.marketDataMode === 'mt5');
  const advanced = useTradingStore((s) => s.advancedQuotes);
  const { digits, spreadPoints } = INSTRUMENTS[symbol];
  const displayedSpread = live ? Math.round((q.ask - q.bid) / point(symbol)) : spreadPoints;
  const color = q.direction === 'up' ? c.up : c.down;
  const small = [tabular, { color: c.muted, fontSize: 11 }];
  return (
    <Pressable onPress={() => onPress(symbol)} style={[styles.row, { borderColor: c.border }]}>
      <View style={{ flex: 1 }}>
        {advanced && <Text style={small}>{formatTime(q.time)}  spread: {displayedSpread}</Text>}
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
  const marketDataMode = useTradingStore((s) => s.marketDataMode);
  const toggleSymbol = useTradingStore((s) => s.toggleSymbol);
  const moveSymbol = useTradingStore((s) => s.moveSymbol);
  const feedStatus = useMarketStore((s) => s.feedStatus);
  const availableSymbols = useMarketStore((s) => s.availableSymbols);
  const [selected, setSelected] = useState<SymbolName | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const liveMode = marketDataMode === 'mt5';
  const visibleWatchlist = liveMode && feedStatus !== 'connected'
    ? []
    : watchlist.filter((symbol) => !liveMode || availableSymbols.includes(symbol));

  return (
    <Screen>
      <TopBar
        title="Quotes"
        right={
          <>
            <IconButton icon="add" label="Add or remove symbols" onPress={() => setAdding(true)} />
            <IconButton icon={editing ? 'checkmark' : 'pencil'} label="Edit watchlist" onPress={() => setEditing(!editing)} />
          </>
        }
      />
      {liveMode && (
        <View style={[styles.feedStatus, { borderColor: c.border }]}>
          <Text style={{ color: feedStatus === 'connected' ? c.up : c.down, fontWeight: '700' }}>
            {feedStatus === 'connected'
              ? `MT5 live · ${availableSymbols.length} symbols`
              : feedStatus === 'connecting' ? 'Connecting to MT5 live prices…' : 'MT5 live feed unavailable'}
          </Text>
        </View>
      )}
      <FlatList
        data={visibleWatchlist}
        keyExtractor={(s) => s}
        ListEmptyComponent={<Empty text={liveMode && feedStatus === 'connected' ? 'None of your watched symbols are available from MT5.' : liveMode ? 'Start the MT5 bridge on this computer to load live quotes.' : 'No symbols. Tap + to add one.'} />}
        renderItem={({ item }) => editing ? (
          <View style={[styles.row, { borderColor: c.border }]}>
            <Text style={{ flex: 1, color: c.text, fontSize: 17, fontWeight: '700' }}>{item}</Text>
            <IconButton icon="arrow-up" label={`Move ${item} up`} onPress={() => moveSymbol(item, -1)} />
            <IconButton icon="arrow-down" label={`Move ${item} down`} onPress={() => moveSymbol(item, 1)} />
            <IconButton icon="trash-outline" label={`Remove ${item}`} color={c.down} onPress={() => toggleSymbol(item)} />
          </View>
        ) : <QuoteRow symbol={item} onPress={setSelected} />}
      />
      <OrderActionSheet symbol={selected} onClose={() => setSelected(null)} />
      <Sheet visible={adding} onClose={() => setAdding(false)} title="Symbols">
        {SYMBOLS.filter((s) => !liveMode || availableSymbols.includes(s)).map((s) => (
          <SheetItem key={s} label={`${s} — ${INSTRUMENTS[s].description}`} checked={watchlist.includes(s)} onPress={() => toggleSymbol(s)} />
        ))}
        {liveMode && availableSymbols.length === 0 && <Text style={{ color: c.muted, padding: 16 }}>No MT5 symbols are available yet.</Text>}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  feedStatus: { paddingHorizontal: 12, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  price: { width: 100, alignItems: 'flex-end' },
});

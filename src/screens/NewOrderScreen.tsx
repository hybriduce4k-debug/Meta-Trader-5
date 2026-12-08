import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SplitPriceText } from '../components/SplitPriceText';
import { TickChart } from '../components/TickChart';
import { PriceField, Screen, Sheet, SheetItem, TopBar } from '../components/ui';
import { ORDER_LABELS, sideOf } from '../store/engine';
import { useMarketStore } from '../store/useMarketStore';
import { useTradingStore } from '../store/useTradingStore';
import { useUiStore } from '../store/useUiStore';
import { tabular, useColors } from '../theme';
import type { OrderType, Side, SymbolName } from '../types';
import { parseNumber } from '../utils/format';
import { INSTRUMENTS, SYMBOLS } from '../utils/instruments';
import { point } from '../utils/math';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

export function NewOrderScreen() {
  const params = useLocalSearchParams<{ symbol?: string; orderId?: string }>();
  const symbol: SymbolName = SYMBOLS.includes(params.symbol as SymbolName) ? (params.symbol as SymbolName) : 'EURUSD';
  const orderId = params.orderId === undefined ? undefined : Number(params.orderId);
  const editingOrder = useTradingStore((s) => s.orders.find((order) => order.id === orderId));
  const c = useColors();
  const { bottom } = useSafeAreaInsets();
  const quote = useMarketStore((s) => s.quotes[symbol]);
  const ticks = useMarketStore((s) => s.ticks[symbol]);
  const openMarket = useTradingStore((s) => s.openMarket);
  const placePending = useTradingStore((s) => s.placePending);
  const modifyPendingOrder = useTradingStore((s) => s.modifyPendingOrder);
  const showToast = useUiStore((s) => s.showToast);

  const [type, setType] = useState<OrderType>('market');
  const [picking, setPicking] = useState(false);
  const [lots, setLots] = useState('0.10');
  const [price, setPrice] = useState('');
  const [limitPrice, setLimitPrice] = useState('');
  const [sl, setSl] = useState('');
  const [tp, setTp] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!editingOrder) return;
    const orderDigits = INSTRUMENTS[editingOrder.symbol].digits;
    setType(editingOrder.type);
    setLots(editingOrder.lots.toFixed(2));
    setPrice(editingOrder.price.toFixed(orderDigits));
    setLimitPrice(editingOrder.limitPrice?.toFixed(orderDigits) ?? '');
    setSl(editingOrder.sl?.toFixed(orderDigits) ?? '');
    setTp(editingOrder.tp?.toFixed(orderDigits) ?? '');
  }, [editingOrder?.id]);

  const { digits } = INSTRUMENTS[symbol];
  const step = point(symbol) * 10;
  const stopOffset = step * 20;
  const pending = type !== 'market';
  const stopLimit = type === 'buy_stop_limit' || type === 'sell_stop_limit';
  const volume = parseNumber(lots) ?? 0;
  const defaultSide = pending ? sideOf(type) : 'buy';
  const entryPrice = pending
    ? parseNumber(stopLimit ? limitPrice : price) ?? (defaultSide === 'buy' ? quote.ask : quote.bid)
    : defaultSide === 'buy' ? quote.bid : quote.ask;
  const slBase = entryPrice + (defaultSide === 'buy' ? -stopOffset : stopOffset);
  const tpBase = entryPrice + (defaultSide === 'buy' ? stopOffset : -stopOffset);

  const bumpLots = (delta: number) => setLots(Math.min(100, Math.max(0.01, volume + delta)).toFixed(2));

  const submit = (side: Side) => {
    const request = { symbol, lots: volume, sl: parseNumber(sl), tp: parseNumber(tp) };
    let result: string | null;
    let confirmation: string;
    if (orderId !== undefined) {
      const p = parseNumber(price);
      const limit = parseNumber(limitPrice);
      result = type === 'market'
        ? 'Select a pending order type to modify this order'
        : p === undefined
          ? 'Enter a price for the pending order'
          : modifyPendingOrder(orderId, {
              type,
              lots: volume,
              price: Number(p.toFixed(digits)),
              sl: parseNumber(sl),
              tp: parseNumber(tp),
              ...(stopLimit && limit !== undefined ? { limitPrice: Number(limit.toFixed(digits)) } : {}),
            });
      confirmation = `${ORDER_LABELS[type]} ${volume.toFixed(2)} ${symbol} modified`;
    } else if (type === 'market') {
      result = openMarket({ ...request, side });
      confirmation = `${side.toUpperCase()} ${volume.toFixed(2)} ${symbol} at ${(side === 'buy' ? quote.ask : quote.bid).toFixed(digits)}`;
    } else {
      const p = parseNumber(price);
      const limit = parseNumber(limitPrice);
      result = p === undefined
        ? 'Enter a price for the pending order'
        : placePending({
            ...request,
            type,
            price: Number(p.toFixed(digits)),
            ...(stopLimit && limit !== undefined ? { limitPrice: Number(limit.toFixed(digits)) } : {}),
          });
      confirmation = `${ORDER_LABELS[type]} ${volume.toFixed(2)} ${symbol} placed at ${p?.toFixed(digits) ?? ''}`;
    }
    if (result) setError(result);
    else {
      showToast(confirmation);
      goBack();
      router.navigate('/trade');
    }
  };

  return (
    <Screen>
      <TopBar title={symbol} subtitle={`${orderId === undefined ? '' : 'MODIFY PENDING ORDER · '}${INSTRUMENTS[symbol].description} · SIMULATION`} onBack={goBack} />
      <Pressable onPress={() => setPicking(true)} style={[styles.type, { borderColor: c.border }]} accessibilityLabel="Execution type">
        <Text style={{ color: c.text, fontSize: 16 }}>{ORDER_LABELS[type]} <Ionicons name="chevron-down" size={14} /></Text>
      </Pressable>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled">
          <View style={styles.lots}>
            {[-0.1, -0.01].map((d) => <Step key={d} label={String(d)} onPress={() => bumpLots(d)} />)}
            <TextInput
              value={lots}
              onChangeText={setLots}
              keyboardType="decimal-pad"
              accessibilityLabel="Lot size"
              style={[tabular, styles.lotInput, { color: c.text, borderColor: c.border }]}
            />
            {[0.01, 0.1].map((d) => <Step key={d} label={`+${d}`} onPress={() => bumpLots(d)} />)}
          </View>
          <View style={styles.quotes}>
            <SplitPriceText price={quote.bid} digits={digits} color={c.accent} scale={1.15} />
            <SplitPriceText price={quote.ask} digits={digits} color={c.down} scale={1.15} />
          </View>
          <PriceField label={stopLimit ? 'Stop Price' : 'Price'} value={pending ? price : ''} onChange={setPrice} base={quote.bid} step={step} digits={digits} editable={pending} />
          {stopLimit && <PriceField label="Limit Price" value={limitPrice} onChange={setLimitPrice} base={quote.bid} step={step} digits={digits} />}
          <PriceField label="SL" value={sl} onChange={setSl} base={slBase} step={step} digits={digits} underline="#EF4444" />
          <PriceField label="TP" value={tp} onChange={setTp} base={tpBase} step={step} digits={digits} underline="#2196F3" />
          <TickChart ticks={ticks} />
          {error && <Text style={{ color: c.down, textAlign: 'center', padding: 8 }}>{error}</Text>}
        </ScrollView>
      </KeyboardAvoidingView>
      <View style={{ flexDirection: 'row', paddingBottom: bottom }}>
        {type === 'market' ? (
          <>
            <Action label="SELL" sub={quote.bid.toFixed(digits)} color="#EF4444" onPress={() => submit('sell')} />
            <Action label="BUY" sub={quote.ask.toFixed(digits)} color="#2196F3" onPress={() => submit('buy')} />
          </>
        ) : (
          <Action
            label={`PLACE ${ORDER_LABELS[type].toUpperCase()}`}
            sub="simulated pending order"
            color={sideOf(type) === 'buy' ? '#2196F3' : '#EF4444'}
            onPress={() => submit(sideOf(type))}
          />
        )}
      </View>
      <Sheet visible={picking} onClose={() => setPicking(false)} title="Execution type">
        {(Object.keys(ORDER_LABELS) as OrderType[]).filter((t) => orderId === undefined || t !== 'market').map((t) => (
          <SheetItem key={t} label={ORDER_LABELS[t]} checked={t === type} onPress={() => { setType(t); setPrice(''); setLimitPrice(''); setError(null); setPicking(false); }} />
        ))}
      </Sheet>
    </Screen>
  );
}

function Step({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} style={{ padding: 10 }} accessibilityRole="button">
      <Text style={{ color: c.accent, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

function Action({ label, sub, color, onPress }: { label: string; sub: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.action, { backgroundColor: color }]}>
      <Text style={{ color: '#fff', fontWeight: '800' }}>{label}</Text>
      <Text style={[tabular, { color: '#fff' }]}>{sub}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  type: { alignItems: 'center', padding: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  lots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
  lotInput: { width: 90, textAlign: 'center', fontSize: 22, fontWeight: '700', borderBottomWidth: 2, marginHorizontal: 4 },
  quotes: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 8 },
  action: { flex: 1, alignItems: 'center', paddingVertical: 14 },
});

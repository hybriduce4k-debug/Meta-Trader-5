import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/AppText';
import { CandlestickChart } from '../components/CandlestickChart';
import { openOrder } from '../components/OrderActionSheet';
import { IconButton, Screen, Sheet, SheetItem } from '../components/ui';
import { useMarketStore } from '../store/useMarketStore';
import { useTradingStore } from '../store/useTradingStore';
import { useUiStore } from '../store/useUiStore';
import { useColors } from '../theme';
import { INSTRUMENTS, SYMBOLS, TIMEFRAMES } from '../utils/instruments';
import type { Timeframe } from '../types';

export function ChartsScreen() {
  const c = useColors();
  const { chartSymbol: symbol, timeframe, setTimeframe, setChartSymbol, setDrawer } = useUiStore();
  const candles = useMarketStore((s) => s.candles[symbol][timeframe]);
  const quote = useMarketStore((s) => s.quotes[symbol]);
  const positions = useTradingStore((s) => s.positions);
  const orders = useTradingStore((s) => s.orders);
  const [crosshair, setCrosshair] = useState(false);
  const [indicatorPicker, setIndicatorPicker] = useState(false);
  const [indicators, setIndicators] = useState({ sma20: false, ema50: false });
  const [picking, setPicking] = useState(false);

  return (
    <Screen>
      <View style={[styles.toolbar, { backgroundColor: c.bg2, borderColor: c.border }]}>
        <IconButton icon="menu" label="Open menu" onPress={() => setDrawer(true)} />
        <Pressable onPress={() => setPicking(true)} style={{ flex: 1 }} accessibilityLabel="Change symbol">
          <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>{symbol}, {timeframe} <Ionicons name="chevron-down" size={14} /></Text>
        </Pressable>
        <IconButton icon="locate-outline" label="Crosshair" color={crosshair ? c.accent : c.text} onPress={() => setCrosshair(!crosshair)} />
        <Pressable onPress={() => setIndicatorPicker(true)} style={{ paddingHorizontal: 12 }} accessibilityLabel="Indicators">
          <Text style={{ fontSize: 22, fontStyle: 'italic', fontWeight: '700', color: indicators.sma20 || indicators.ema50 ? c.accent : c.text }}>f</Text>
        </Pressable>
        <IconButton icon="add" label="New order" onPress={() => openOrder(symbol)} />
      </View>
      <View style={[styles.frames, { borderColor: c.border }]}>
        {(Object.keys(TIMEFRAMES) as Timeframe[]).map((t) => (
          <Pressable key={t} onPress={() => setTimeframe(t)} style={[styles.frame, t === timeframe && { borderBottomColor: c.accent }]}>
            <Text style={{ color: t === timeframe ? c.accent : c.muted, fontWeight: '600' }}>{t}</Text>
          </Pressable>
        ))}
      </View>
      <CandlestickChart
        candles={candles}
        quote={quote}
        digits={INSTRUMENTS[symbol].digits}
        positions={positions.filter((p) => p.symbol === symbol)}
        orders={orders.filter((o) => o.symbol === symbol)}
        indicators={indicators}
        crosshair={crosshair}
      />
      <Sheet visible={indicatorPicker} onClose={() => setIndicatorPicker(false)} title="Indicators">
        <SheetItem
          label="Moving Average (SMA 20)"
          checked={indicators.sma20}
          onPress={() => setIndicators((current) => ({ ...current, sma20: !current.sma20 }))}
        />
        <SheetItem
          label="Exponential Moving Average (EMA 50)"
          checked={indicators.ema50}
          onPress={() => setIndicators((current) => ({ ...current, ema50: !current.ema50 }))}
        />
        <View style={styles.indicatorLegend}>
          <Text style={{ color: '#2196F3' }}>SMA 20 — Blue</Text>
          <Text style={{ color: '#F59E0B' }}>EMA 50 — Orange</Text>
        </View>
      </Sheet>
      <Sheet visible={picking} onClose={() => setPicking(false)} title="Symbol">
        {SYMBOLS.map((s) => (
          <SheetItem key={s} label={s} checked={s === symbol} onPress={() => { setChartSymbol(s); setPicking(false); }} />
        ))}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 54, borderBottomWidth: StyleSheet.hairlineWidth },
  frames: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  frame: { flex: 1, alignItems: 'center', paddingVertical: 8, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  indicatorLegend: { flexDirection: 'row', justifyContent: 'space-around', padding: 14 },
});

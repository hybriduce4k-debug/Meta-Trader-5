import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../components/AppText';
import { CandlestickChart, type ChartDrawing, type ChartDrawingPoint, type ChartDrawingTool } from '../components/CandlestickChart';
import { openOrder } from '../components/OrderActionSheet';
import { IconButton, Screen, Sheet, SheetItem } from '../components/ui';
import { useMarketStore } from '../store/useMarketStore';
import { useTradingStore } from '../store/useTradingStore';
import { useUiStore } from '../store/useUiStore';
import { tabular, useColors } from '../theme';
import { INSTRUMENTS, SYMBOLS, TIMEFRAMES } from '../utils/instruments';
import type { Timeframe } from '../types';
import { parseNumber } from '../utils/format';

export function ChartsScreen() {
  const c = useColors();
  const { chartSymbol: symbol, timeframe, setTimeframe, setChartSymbol, setDrawer } = useUiStore();
  const showToast = useUiStore((s) => s.showToast);
  const candles = useMarketStore((s) => s.candles[symbol][timeframe]);
  const quote = useMarketStore((s) => s.quotes[symbol]);
  const positions = useTradingStore((s) => s.positions);
  const orders = useTradingStore((s) => s.orders);
  const openMarket = useTradingStore((s) => s.openMarket);
  const [crosshair, setCrosshair] = useState(false);
  const [indicatorPicker, setIndicatorPicker] = useState(false);
  const [indicators, setIndicators] = useState({ sma20: false, ema50: false });
  const [picking, setPicking] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [oneClickTrading, setOneClickTrading] = useState(false);
  const [lots, setLots] = useState('0.01');
  const [drawingTool, setDrawingTool] = useState<ChartDrawingTool | null>(null);
  const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
  const [trendStart, setTrendStart] = useState<ChartDrawingPoint | null>(null);
  const volume = parseNumber(lots) ?? 0;
  const { digits } = INSTRUMENTS[symbol];

  useEffect(() => {
    setDrawings([]);
    setDrawingTool(null);
    setTrendStart(null);
  }, [symbol, timeframe]);

  const selectDrawingTool = (tool: ChartDrawingTool) => {
    setCrosshair(false);
    setDrawingTool(tool);
    setTrendStart(null);
    setToolsOpen(false);
    showToast(tool === 'trend' ? 'Tap the chart to set the trend line start' : 'Tap the chart to place the drawing');
  };
  const addDrawingPoint = (point: ChartDrawingPoint) => {
    if (!drawingTool) return;
    if (drawingTool === 'trend') {
      if (!trendStart) {
        setTrendStart(point);
        showToast('Tap again to set the trend line end');
        return;
      }
      setDrawings((current) => [...current, { kind: 'trend', start: trendStart, end: point }]);
      setTrendStart(null);
    } else if (drawingTool === 'horizontal') {
      setDrawings((current) => [...current, { kind: 'horizontal', price: point.price }]);
    } else {
      setDrawings((current) => [...current, { kind: 'vertical', time: point.time }]);
    }
    setDrawingTool(null);
    showToast('Chart drawing added');
  };
  const quickTrade = (side: 'buy' | 'sell') => {
    if (!volume) {
      showToast('Enter a trade volume first');
      return;
    }
    const error = openMarket({ symbol, side, lots: volume });
    if (error) {
      showToast(error);
      return;
    }
    const price = side === 'buy' ? quote.ask : quote.bid;
    showToast(`${side.toUpperCase()} ${volume.toFixed(2)} ${symbol} at ${price.toFixed(digits)}`);
  };

  return (
    <Screen>
      <View style={[styles.toolbar, { backgroundColor: c.bg2, borderColor: c.border }]}>
        <IconButton icon="menu" label="Open menu" onPress={() => setDrawer(true)} />
        <Pressable onPress={() => setPicking(true)} style={{ flex: 1 }} accessibilityLabel={`Change symbol, current ${symbol}`}>
          <Text numberOfLines={1} style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{timeframe} <Ionicons name="chevron-down" size={14} /></Text>
        </Pressable>
        <IconButton
          icon="locate-outline"
          label="Crosshair"
          color={crosshair ? c.accent : c.text}
          onPress={() => {
            const enabled = !crosshair;
            setCrosshair(enabled);
            if (enabled) {
              setDrawingTool(null);
              setTrendStart(null);
            }
          }}
        />
        <Pressable onPress={() => setIndicatorPicker(true)} style={{ paddingHorizontal: 12 }} accessibilityLabel="Indicators">
          <Text style={{ fontSize: 22, fontStyle: 'italic', fontWeight: '700', color: indicators.sma20 || indicators.ema50 ? c.accent : c.text }}>f</Text>
        </Pressable>
        <IconButton
          icon="shapes-outline"
          label="Chart drawing tools"
          color={drawingTool ? c.accent : c.text}
          onPress={() => setToolsOpen(true)}
        />
        <IconButton
          icon="swap-horizontal-outline"
          label={oneClickTrading ? 'Disable one-click trading' : 'Enable one-click trading'}
          color={oneClickTrading ? c.accent : c.text}
          onPress={() => setOneClickTrading(!oneClickTrading)}
        />
        <IconButton icon="add" label="New order" onPress={() => openOrder(symbol)} />
      </View>
      <View style={[styles.frames, { borderColor: c.border }]}>
        {(Object.keys(TIMEFRAMES) as Timeframe[]).map((t) => (
          <Pressable key={t} onPress={() => setTimeframe(t)} style={[styles.frame, t === timeframe && { borderBottomColor: c.accent }]}>
            <Text style={{ color: t === timeframe ? c.accent : c.muted, fontWeight: '600' }}>{t}</Text>
          </Pressable>
        ))}
      </View>
      {oneClickTrading && (
        <View style={[styles.quickTrade, { borderColor: c.border, backgroundColor: c.bg2 }]}>
          <Pressable onPress={() => quickTrade('sell')} style={[styles.quickAction, { backgroundColor: c.down }]} accessibilityRole="button" accessibilityLabel="Sell at market">
            <Text style={styles.quickLabel}>SELL</Text>
            <Text style={[tabular, styles.quickPrice]}>{quote.bid.toFixed(digits)}</Text>
          </Pressable>
          <View style={[styles.volumeControl, { borderColor: c.border }]}>
            <Pressable
              onPress={() => setLots(Math.max(0.01, (parseNumber(lots) ?? 0.01) - 0.01).toFixed(2))}
              style={styles.volumeStep}
              accessibilityRole="button"
              accessibilityLabel="Decrease lot size"
            >
              <Ionicons name="chevron-down" size={16} color={c.text} />
            </Pressable>
            <TextInput
              value={lots}
              onChangeText={setLots}
              keyboardType="decimal-pad"
              maxLength={6}
              accessibilityLabel="One-click trade volume in lots"
              style={[tabular, styles.volumeInput, { color: c.text }]}
            />
            <Pressable
              onPress={() => setLots(Math.min(100, (parseNumber(lots) ?? 0.01) + 0.01).toFixed(2))}
              style={styles.volumeStep}
              accessibilityRole="button"
              accessibilityLabel="Increase lot size"
            >
              <Ionicons name="chevron-up" size={16} color={c.text} />
            </Pressable>
          </View>
          <Pressable onPress={() => quickTrade('buy')} style={[styles.quickAction, { backgroundColor: c.accent }]} accessibilityRole="button" accessibilityLabel="Buy at market">
            <Text style={styles.quickLabel}>BUY</Text>
            <Text style={[tabular, styles.quickPrice]}>{quote.ask.toFixed(digits)}</Text>
          </Pressable>
        </View>
      )}
      <View style={{ flex: 1 }}>
        <CandlestickChart
          candles={candles}
          quote={quote}
          digits={digits}
          positions={positions.filter((p) => p.symbol === symbol)}
          orders={orders.filter((o) => o.symbol === symbol)}
          indicators={indicators}
          crosshair={crosshair}
          drawingTool={drawingTool}
          drawings={drawings}
          onDrawingPoint={addDrawingPoint}
        />
        <View pointerEvents="none" style={[styles.chartInfo, { backgroundColor: c.bg }]}>
          <Text style={{ color: c.text, fontSize: 11, fontWeight: '700' }}>{symbol} · {timeframe}</Text>
          <Text style={{ color: c.muted, fontSize: 10 }}>{INSTRUMENTS[symbol].description} · simulated</Text>
        </View>
      </View>
      <Sheet visible={toolsOpen} onClose={() => setToolsOpen(false)} title="Chart drawing tools">
        <SheetItem label="Horizontal line" icon="remove-outline" onPress={() => selectDrawingTool('horizontal')} />
        <SheetItem label="Vertical line" icon="git-commit-outline" onPress={() => selectDrawingTool('vertical')} />
        <SheetItem label="Trend line" icon="trending-up-outline" onPress={() => selectDrawingTool('trend')} />
        <SheetItem
          label="Clear chart drawings"
          icon="trash-outline"
          color={c.down}
          onPress={() => {
            setDrawings([]);
            setDrawingTool(null);
            setTrendStart(null);
            setToolsOpen(false);
            showToast('Chart drawings cleared');
          }}
        />
      </Sheet>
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
  quickTrade: { flexDirection: 'row', alignItems: 'stretch', gap: 4, padding: 5, borderBottomWidth: StyleSheet.hairlineWidth },
  quickAction: { flex: 1, justifyContent: 'center', alignItems: 'center', minHeight: 46, borderRadius: 4, paddingHorizontal: 4 },
  quickLabel: { color: '#fff', fontSize: 11, fontWeight: '700' },
  quickPrice: { color: '#fff', fontSize: 15, fontWeight: '700' },
  volumeControl: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 4 },
  volumeStep: { width: 26, height: 42, justifyContent: 'center', alignItems: 'center' },
  volumeInput: { width: 48, textAlign: 'center', fontSize: 15, fontWeight: '700' },
  chartInfo: { position: 'absolute', top: 4, left: 4, paddingHorizontal: 4, paddingVertical: 2 },
  indicatorLegend: { flexDirection: 'row', justifyContent: 'space-around', padding: 14 },
});

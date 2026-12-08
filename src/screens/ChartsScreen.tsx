import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { CandlestickChart } from '../components/CandlestickChart';
import { DepthOfMarketSheet } from '../components/DepthOfMarketSheet';
import { openOrder } from '../components/OrderActionSheet';
import { IconButton, Screen, Sheet, SheetItem } from '../components/ui';
import { useMarketStore } from '../store/useMarketStore';
import { useTradingStore } from '../store/useTradingStore';
import { useUiStore } from '../store/useUiStore';
import { useColors } from '../theme';
import { INSTRUMENTS, SYMBOLS, TIMEFRAMES } from '../utils/instruments';
import type { ChartDrawing, ChartType, DrawingMode, IndicatorId, Side, Timeframe } from '../types';

const QUICK_TRADE_VOLUMES = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10];
const INDICATORS: { id: IndicatorId; label: string }[] = [
  { id: 'sma20', label: 'Moving Average (SMA 20)' },
  { id: 'ema50', label: 'Exponential Moving Average (EMA 50)' },
  { id: 'bollinger20', label: 'Bollinger Bands (20, 2)' },
  { id: 'rsi14', label: 'Relative Strength Index (14)' },
  { id: 'macd', label: 'MACD (12, 26, 9)' },
  { id: 'atr14', label: 'Average True Range (14)' },
];

export function ChartsScreen() {
  const c = useColors();
  const { width, height } = useWindowDimensions();
  const landscape = width > height && height < 600;
  const { chartSymbol: symbol, timeframe, setTimeframe, setChartSymbol, setDrawer } = useUiStore();
  const candles = useMarketStore((s) => s.candles[symbol][timeframe]);
  const quote = useMarketStore((s) => s.quotes[symbol]);
  const openMarket = useTradingStore((s) => s.openMarket);
  const positions = useTradingStore((s) => s.positions);
  const orders = useTradingStore((s) => s.orders);
  const showToast = useUiStore((s) => s.showToast);
  const [crosshair, setCrosshair] = useState(false);
  const [indicatorPicker, setIndicatorPicker] = useState(false);
  const [indicators, setIndicators] = useState<Record<IndicatorId, boolean>>({
    sma20: false, ema50: false, bollinger20: false, rsi14: false, macd: false, atr14: false,
  });
  const [picking, setPicking] = useState(false);
  const [volumePicker, setVolumePicker] = useState(false);
  const [chartTypePicker, setChartTypePicker] = useState(false);
  const [drawingPicker, setDrawingPicker] = useState(false);
  const [drawingMode, setDrawingMode] = useState<DrawingMode | null>(null);
  const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
  const [depthVisible, setDepthVisible] = useState(false);
  const [chartType, setChartType] = useState<ChartType>('candles');
  const [lots, setLots] = useState(0.01);
  const digits = INSTRUMENTS[symbol].digits;

  const placeQuickTrade = (side: Side) => {
    const error = openMarket({ symbol, side, lots });
    if (error) {
      showToast(error);
      return;
    }
    const price = side === 'buy' ? quote.ask : quote.bid;
    showToast(`${side.toUpperCase()} ${lots.toFixed(2)} ${symbol} at ${price.toFixed(digits)}`);
  };

  return (
    <Screen>
      <View style={[styles.toolbar, landscape && styles.compactToolbar, { backgroundColor: c.bg2, borderColor: c.border }]}>
        <IconButton icon="menu" label="Open menu" onPress={() => setDrawer(true)} />
        <Pressable onPress={() => setPicking(true)} style={{ flex: 1 }} accessibilityLabel="Change symbol">
          <Text style={{ color: c.text, fontWeight: '700', fontSize: landscape ? 14 : 16 }}>{symbol}, {timeframe} <Ionicons name="chevron-down" size={14} /></Text>
          {!landscape && <Text style={{ color: c.muted, fontSize: 10 }}>SIMULATION</Text>}
        </Pressable>
        <IconButton icon="locate-outline" label="Crosshair" color={crosshair ? c.accent : c.text} onPress={() => setCrosshair(!crosshair)} />
        <Pressable onPress={() => setIndicatorPicker(true)} style={{ paddingHorizontal: 12 }} accessibilityLabel="Indicators">
          <Text style={{ fontSize: 22, fontStyle: 'italic', fontWeight: '700', color: Object.values(indicators).some(Boolean) ? c.accent : c.text }}>f</Text>
        </Pressable>
        <IconButton icon="brush-outline" label="Drawing tools" color={drawingMode ? c.accent : c.text} onPress={() => setDrawingPicker(true)} />
        <IconButton icon="layers-outline" label="Depth of Market (simulated)" onPress={() => setDepthVisible(true)} />
        <IconButton icon="add" label="New order" onPress={() => openOrder(symbol)} />
      </View>
      <View style={[styles.frames, landscape && styles.compactFrames, { borderColor: c.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.frameScroll}>
          {(Object.keys(TIMEFRAMES) as Timeframe[]).map((t) => (
            <Pressable key={t} onPress={() => setTimeframe(t)} style={[styles.frame, landscape && styles.compactFrame, t === timeframe && { borderBottomColor: c.accent }]}>
              <Text style={{ color: t === timeframe ? c.accent : c.muted, fontWeight: '600' }}>{t}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <IconButton icon="bar-chart-outline" label="Chart type" onPress={() => setChartTypePicker(true)} />
      </View>
      <View style={[styles.quickTrade, landscape && styles.compactQuickTrade, { backgroundColor: c.bg2, borderColor: c.border }]}>
        <QuickTradeButton side="sell" price={quote.bid} digits={digits} onPress={() => placeQuickTrade('sell')} />
        <Pressable
          onPress={() => setVolumePicker(true)}
          accessibilityRole="button"
          accessibilityLabel={`Order volume ${lots.toFixed(2)} lots. Change volume`}
          style={[styles.volume, { borderColor: c.border }]}
        >
          <Text style={{ color: c.muted, fontSize: 8, fontWeight: '700' }}>LOTS</Text>
          <Text style={[styles.volumeText, { color: c.text }]}>{lots.toFixed(2)} <Ionicons name="chevron-down" size={11} color={c.muted} /></Text>
        </Pressable>
        <QuickTradeButton side="buy" price={quote.ask} digits={digits} onPress={() => placeQuickTrade('buy')} />
      </View>
      <CandlestickChart
        candles={candles}
        quote={quote}
        digits={digits}
        chartType={chartType}
        positions={positions.filter((p) => p.symbol === symbol)}
        orders={orders.filter((o) => o.symbol === symbol)}
        indicators={indicators}
        crosshair={crosshair}
        symbol={symbol}
        timeframe={timeframe}
        drawingMode={drawingMode}
        drawings={drawings}
        onAddDrawing={(drawing) => {
          setDrawings((current) => [...current, drawing]);
          if (drawing.type === 'horizontal') {
            showToast('Horizontal line added');
          } else {
            showToast('Trendline added');
            setDrawingMode(null);
          }
        }}
      />
      <Sheet visible={indicatorPicker} onClose={() => setIndicatorPicker(false)} title="Indicators">
        {INDICATORS.map(({ id, label }) => (
          <SheetItem
            key={id}
            label={label}
            checked={indicators[id]}
            onPress={() => setIndicators((current) => ({ ...current, [id]: !current[id] }))}
          />
        ))}
        <View style={styles.indicatorLegend}>
          <Text style={{ color: c.muted, fontSize: 11 }}>Overlay: SMA, EMA, Bollinger Bands</Text>
          <Text style={{ color: c.muted, fontSize: 11 }}>Lower panels: RSI, MACD, ATR</Text>
        </View>
      </Sheet>
      <Sheet visible={drawingPicker} onClose={() => setDrawingPicker(false)} title="Analytical objects">
        <SheetItem label="Horizontal line" checked={drawingMode === 'horizontal'} onPress={() => { setDrawingMode('horizontal'); setDrawingPicker(false); }} />
        <SheetItem label="Trendline (tap two points)" checked={drawingMode === 'trendline'} onPress={() => { setDrawingMode('trendline'); setDrawingPicker(false); }} />
        <SheetItem
          label="Stop drawing"
          onPress={() => { setDrawingMode(null); setDrawingPicker(false); }}
        />
        <SheetItem
          label="Clear drawings on this chart"
          color={c.down}
          onPress={() => {
            setDrawings((current) => current.filter((drawing) => drawing.symbol !== symbol || drawing.timeframe !== timeframe));
            setDrawingPicker(false);
            showToast('Chart drawings cleared');
          }}
        />
      </Sheet>
      <DepthOfMarketSheet visible={depthVisible} onClose={() => setDepthVisible(false)} symbol={symbol} quote={quote} />
      <Sheet visible={picking} onClose={() => setPicking(false)} title="Symbol">
        {SYMBOLS.map((s) => (
          <SheetItem key={s} label={s} checked={s === symbol} onPress={() => { setChartSymbol(s); setPicking(false); }} />
        ))}
      </Sheet>
      <Sheet visible={volumePicker} onClose={() => setVolumePicker(false)} title="Quick trade volume">
        {QUICK_TRADE_VOLUMES.map((volume) => (
          <SheetItem
            key={volume}
            label={`${volume.toFixed(2)} lots`}
            checked={volume === lots}
            onPress={() => { setLots(volume); setVolumePicker(false); }}
          />
        ))}
      </Sheet>
      <Sheet visible={chartTypePicker} onClose={() => setChartTypePicker(false)} title="Chart type">
        {([
          ['bars', 'Bars'],
          ['candles', 'Candlesticks'],
          ['line', 'Line'],
        ] as [ChartType, string][]).map(([type, label]) => (
          <SheetItem
            key={type}
            label={label}
            checked={chartType === type}
            onPress={() => { setChartType(type); setChartTypePicker(false); }}
          />
        ))}
      </Sheet>
    </Screen>
  );
}

function QuickTradeButton({ side, price, digits, onPress }: { side: Side; price: number; digits: number; onPress: () => void }) {
  const color = side === 'sell' ? '#EF5350' : '#2196F3';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${side.toUpperCase()} at ${price.toFixed(digits)}`}
      accessibilityHint="Opens a simulated market position using the selected lot size"
      style={[styles.quickTradeButton, { backgroundColor: color }]}
    >
      <Text style={styles.quickTradeLabel}>{side.toUpperCase()}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={styles.quickTradePrice}>{price.toFixed(digits)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 54, borderBottomWidth: StyleSheet.hairlineWidth },
  compactToolbar: { minHeight: 40, paddingHorizontal: 4 },
  frames: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: StyleSheet.hairlineWidth },
  compactFrames: { minHeight: 30 },
  frameScroll: { flex: 1 },
  frame: { minWidth: 46, alignItems: 'center', paddingVertical: 8, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  compactFrame: { paddingVertical: 4 },
  quickTrade: { flexDirection: 'row', alignItems: 'stretch', gap: 4, paddingHorizontal: 6, paddingVertical: 5, borderBottomWidth: StyleSheet.hairlineWidth },
  compactQuickTrade: { paddingVertical: 2 },
  quickTradeButton: { flex: 1, minWidth: 0, minHeight: 38, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4, borderRadius: 2 },
  quickTradeLabel: { color: '#fff', fontSize: 10, lineHeight: 12, fontWeight: '800' },
  quickTradePrice: { color: '#fff', fontSize: 12, lineHeight: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  volume: { width: 68, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 2 },
  volumeText: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  indicatorLegend: { alignItems: 'center', padding: 12, gap: 3 },
});

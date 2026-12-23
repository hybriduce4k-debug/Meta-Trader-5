import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { Text, TextInput } from '../components/AppText';
import { CandlestickChart, type ChartDrawing, type ChartDrawingPoint, type ChartDrawingTool } from '../components/CandlestickChart';
import { Screen, Sheet, SheetItem } from '../components/ui';
import { useMarketStore } from '../store/useMarketStore';
import { fetchMt5Candles } from '../store/mt5MarketData';
import { useTradingStore } from '../store/useTradingStore';
import { useUiStore } from '../store/useUiStore';
import { tabular, useColors } from '../theme';
import { INSTRUMENTS, SYMBOLS, TIMEFRAMES } from '../utils/instruments';
import type { SymbolName, Timeframe } from '../types';
import { parseNumber } from '../utils/format';

const TILE_SYMBOLS: SymbolName[] = ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD'];

export function ChartsScreen() {
  const c = useColors();
  const { chartSymbol: symbol, timeframe, setTimeframe, setChartSymbol } = useUiStore();
  const showToast = useUiStore((s) => s.showToast);
  const marketDataMode = useTradingStore((s) => s.marketDataMode);
  const candles = useMarketStore((s) => s.candles[symbol][timeframe]);
  const allCandles = useMarketStore((s) => s.candles);
  const quote = useMarketStore((s) => s.quotes[symbol]);
  const allQuotes = useMarketStore((s) => s.quotes);
  const feedStatus = useMarketStore((s) => s.feedStatus);
  const availableSymbols = useMarketStore((s) => s.availableSymbols);
  const setHistoricalCandles = useMarketStore((s) => s.setHistoricalCandles);
  const positions = useTradingStore((s) => s.positions);
  const orders = useTradingStore((s) => s.orders);
  const openMarket = useTradingStore((s) => s.openMarket);
  const [crosshair, setCrosshair] = useState(false);
  const [indicatorPicker, setIndicatorPicker] = useState(false);
  const [indicators, setIndicators] = useState({ sma20: false, ema50: false });
  const [picking, setPicking] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [oneClickPanelVisible, setOneClickPanelVisible] = useState(true);
  const [tileMode, setTileMode] = useState(false);
  const [lots, setLots] = useState('0.01');
  const [drawingTool, setDrawingTool] = useState<ChartDrawingTool | null>(null);
  const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
  const [trendStart, setTrendStart] = useState<ChartDrawingPoint | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const liveMode = marketDataMode === 'mt5';
  const availableSymbolsKey = availableSymbols.join(',');
  const tileSymbols = [symbol, ...TILE_SYMBOLS.filter((tileSymbol) => tileSymbol !== symbol)]
    .filter((tileSymbol) => !liveMode || availableSymbols.includes(tileSymbol))
    .slice(0, 4);
  const historyTargets = useMemo(
    () => !liveMode || feedStatus !== 'connected'
      ? []
      : (tileMode ? tileSymbols : [symbol]).filter((item) => availableSymbols.includes(item)),
    [liveMode, feedStatus, tileMode, symbol, availableSymbolsKey],
  );
  const historyKey = historyTargets.join(',');
  const chartAvailable = !liveMode || (feedStatus === 'connected' && availableSymbols.includes(symbol));
  const volume = parseNumber(lots) ?? 0;
  const { digits } = INSTRUMENTS[symbol];

  useEffect(() => {
    setDrawings([]);
    setDrawingTool(null);
    setTrendStart(null);
  }, [symbol, timeframe]);

  useEffect(() => {
    if (liveMode && feedStatus === 'connected' && availableSymbols.length > 0 && !availableSymbols.includes(symbol)) {
      setChartSymbol(availableSymbols[0]);
    }
  }, [liveMode, feedStatus, availableSymbolsKey, symbol, setChartSymbol]);

  useEffect(() => {
    if (!liveMode || feedStatus !== 'connected' || historyTargets.length === 0) return undefined;
    const controller = new AbortController();
    let active = true;
    setHistoryLoading(true);
    setHistoryError('');
    void Promise.all(historyTargets.map(async (target) => {
      try {
        return { symbol: target, candles: await fetchMt5Candles(target, timeframe, controller.signal), error: '' };
      } catch (error) {
        return {
          symbol: target,
          candles: null,
          error: error instanceof Error ? error.message : `Unable to load ${target} MT5 candle history.`,
        };
      }
    })).then((results) => {
      if (!active) return;
      const failures = results.filter((result) => result.candles === null);
      for (const result of results) {
        if (result.candles) setHistoricalCandles(result.symbol, timeframe, result.candles);
      }
      setHistoryError(failures.map((result) => result.error).join(' '));
      setHistoryLoading(false);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [liveMode, feedStatus, historyKey, timeframe, setHistoricalCandles]);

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
    if (liveMode && (feedStatus !== 'connected' || !availableSymbols.includes(symbol))) {
      showToast('A live MT5 quote is required to place this simulated trade');
      return;
    }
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
      <View style={[styles.toolbar, { backgroundColor: c.bg, borderColor: c.border }]}>
        <Pressable onPress={() => setPicking(true)} style={styles.timeframeButton} accessibilityLabel={`Change symbol, current ${symbol}`}>
          <Text numberOfLines={1} style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{timeframe}</Text>
        </Pressable>
        <View style={styles.toolbarSpacer} />
        <View style={styles.primaryTools}>
          <Pressable
            onPress={() => {
              const enabled = !crosshair;
              setCrosshair(enabled);
              if (enabled) {
                setDrawingTool(null);
                setTrendStart(null);
              }
            }}
            accessibilityRole="button"
            accessibilityLabel="Crosshair"
            accessibilityState={{ selected: crosshair }}
            style={styles.toolbarButton}
          >
            <Svg width={24} height={24} viewBox="0 0 24 24">
              <Line x1="12" y1="2" x2="12" y2="8.5" stroke={crosshair ? c.accent : c.text} strokeWidth={1.6} strokeLinecap="round" />
              <Line x1="12" y1="15.5" x2="12" y2="22" stroke={crosshair ? c.accent : c.text} strokeWidth={1.6} strokeLinecap="round" />
              <Line x1="2" y1="12" x2="8.5" y2="12" stroke={crosshair ? c.accent : c.text} strokeWidth={1.6} strokeLinecap="round" />
              <Line x1="15.5" y1="12" x2="22" y2="12" stroke={crosshair ? c.accent : c.text} strokeWidth={1.6} strokeLinecap="round" />
            </Svg>
          </Pressable>
          <Pressable onPress={() => setIndicatorPicker(true)} style={styles.toolbarButton} accessibilityRole="button" accessibilityLabel="Indicators">
            <Text style={{ color: indicators.sma20 || indicators.ema50 ? c.accent : c.text, fontFamily: 'serif', fontSize: 24, fontStyle: 'italic', lineHeight: 28 }}>f</Text>
          </Pressable>
          <Pressable
            onPress={() => setToolsOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Chart drawing tools"
            accessibilityState={{ selected: drawingTool !== null }}
            style={styles.toolbarButton}
          >
            <Svg width={24} height={24} viewBox="0 0 24 24">
              <Rect x="2.5" y="10" width="7" height="9" rx="0.5" fill="none" stroke={drawingTool ? c.accent : c.text} strokeWidth={1.6} />
              <Circle cx="15.5" cy="6.5" r="4" fill="none" stroke={drawingTool ? c.accent : c.text} strokeWidth={1.6} />
              <Path d="M12.5 21 17 12.5 21.5 21Z" fill="none" stroke={drawingTool ? c.accent : c.text} strokeWidth={1.6} strokeLinejoin="round" />
            </Svg>
          </Pressable>
        </View>
        <View style={styles.toolbarGap} />
        <View style={styles.secondaryTools}>
          <Pressable
            onPress={() => setOneClickPanelVisible((visible) => !visible)}
            accessibilityRole="button"
            accessibilityLabel={oneClickPanelVisible ? 'Hide one-click trading panel' : 'Show one-click trading panel'}
            accessibilityState={{ selected: oneClickPanelVisible }}
            style={styles.toolbarButton}
          >
            <Svg width={24} height={20} viewBox="0 0 24 20">
              <Circle cx="9" cy="10" r="7" fill="none" stroke={c.down} strokeWidth={3} />
              <Circle cx="15" cy="10" r="7" fill="none" stroke={c.accent} strokeWidth={3} />
            </Svg>
          </Pressable>
          <Pressable
            onPress={() => {
              if (!tileMode) {
                setCrosshair(false);
                setDrawingTool(null);
                setTrendStart(null);
              }
              setTileMode((enabled) => !enabled);
            }}
            accessibilityRole="button"
            accessibilityLabel={tileMode ? 'Show single chart' : 'Tile charts'}
            accessibilityState={{ selected: tileMode }}
            style={styles.toolbarButton}
          >
            <Svg width={24} height={20} viewBox="0 0 24 20">
              <Rect x="2" y="2.5" width="14" height="14" rx="2" fill={c.down} />
              <Rect x="7" y="2.5" width="15" height="14" rx="2" fill={c.accent} />
              <Rect x="10" y="7" width="8" height="5" rx="1" fill={c.bg} />
            </Svg>
          </Pressable>
        </View>
      </View>
      {oneClickPanelVisible && (!liveMode || (feedStatus === 'connected' && availableSymbols.includes(symbol))) && (
        <View style={[styles.quickTrade, { borderColor: c.border, backgroundColor: c.bg }]}>
          <QuickTradeButton
            label="SELL"
            price={quote.bid}
            digits={digits}
            color={c.down}
            accessibilityLabel="Sell at market"
            onPress={() => quickTrade('sell')}
          />
          <View style={[styles.volumeControl, { borderColor: c.border, backgroundColor: c.bg }]}>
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
          <QuickTradeButton
            label="BUY"
            price={quote.ask}
            digits={digits}
            color={c.accent}
            accessibilityLabel="Buy at market"
            onPress={() => quickTrade('buy')}
          />
        </View>
      )}
      {liveMode && (
        <View style={[styles.feedStatus, { borderColor: c.border }]}>
          <Text style={{ color: feedStatus === 'connected' ? c.up : c.down, fontWeight: '700' }}>
            {feedStatus === 'connected'
              ? `MT5 live · ${availableSymbols.length} symbols`
              : feedStatus === 'connecting' ? 'Connecting to MT5 live prices…' : 'MT5 live feed unavailable'}
          </Text>
        </View>
      )}
      <View style={[styles.frames, { borderColor: c.border }]}>
        {(Object.keys(TIMEFRAMES) as Timeframe[]).map((t) => (
          <Pressable key={t} onPress={() => setTimeframe(t)} style={[styles.frame, t === timeframe && { borderBottomColor: c.accent }]}>
            <Text style={{ color: t === timeframe ? c.accent : c.muted, fontWeight: '600' }}>{t}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flex: 1 }}>
        {liveMode && (!chartAvailable || historyLoading || historyError) ? (
          <View style={styles.marketMessage}>
            <Text style={{ color: c.muted, textAlign: 'center' }}>
              {!chartAvailable
                ? 'This symbol has no current quote from the connected MT5 terminal.'
                : historyLoading ? 'Loading real MT5 candle history…' : historyError}
            </Text>
          </View>
        ) : tileMode ? (
          <View style={styles.tileGrid}>
            {tileSymbols.map((tileSymbol) => (
              <Pressable
                key={tileSymbol}
                onPress={() => {
                  setChartSymbol(tileSymbol);
                  setTileMode(false);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Open ${tileSymbol} chart`}
                style={[styles.tileChart, { borderColor: c.border }]}
              >
                <CandlestickChart
                  candles={allCandles[tileSymbol][timeframe]}
                  quote={allQuotes[tileSymbol]}
                  digits={INSTRUMENTS[tileSymbol].digits}
                  positions={positions.filter((position) => position.symbol === tileSymbol)}
                  orders={orders.filter((order) => order.symbol === tileSymbol)}
                  indicators={indicators}
                  crosshair={false}
                  drawingTool={null}
                  drawings={[]}
                  onDrawingPoint={addDrawingPoint}
                />
                <View pointerEvents="none" style={[styles.tileInfo, { backgroundColor: c.bg }]}>
                  <Text style={{ color: c.text, fontSize: 10, fontWeight: '700' }}>{tileSymbol} · {timeframe}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : (
          <>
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
              <Text style={{ color: c.muted, fontSize: 10 }}>{INSTRUMENTS[symbol].description} · {liveMode ? 'MT5 live' : 'simulated'}</Text>
            </View>
          </>
        )}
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
        {SYMBOLS.filter((s) => !liveMode || availableSymbols.includes(s)).map((s) => (
          <SheetItem key={s} label={s} checked={s === symbol} onPress={() => { setChartSymbol(s); setPicking(false); }} />
        ))}
        {liveMode && availableSymbols.length === 0 && <Text style={{ color: c.muted, padding: 16 }}>No MT5 symbols are available yet.</Text>}
      </Sheet>
    </Screen>
  );
}

function QuickTradeButton({
  label, price, digits, color, accessibilityLabel, onPress,
}: {
  label: string;
  price: number;
  digits: number;
  color: string;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const formattedPrice = price.toFixed(digits);
  const previousPrice = useRef(price);
  const previousFormattedPrice = useRef(formattedPrice);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [flashDirection, setFlashDirection] = useState<'up' | 'down' | null>(null);

  useEffect(() => {
    const direction = price > previousPrice.current ? 'up' : price < previousPrice.current ? 'down' : null;
    const displayedPriceChanged = formattedPrice !== previousFormattedPrice.current;
    previousPrice.current = price;
    if (!displayedPriceChanged || !direction) return;

    previousFormattedPrice.current = formattedPrice;
    setFlashDirection(direction);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => {
      flashTimer.current = null;
      setFlashDirection(null);
    }, 180);
  }, [price, formattedPrice]);

  useEffect(() => () => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
  }, []);

  return (
    <Pressable
      onPress={onPress}
      style={[styles.quickAction, { backgroundColor: color }]}
      accessibilityRole="button"
      accessibilityLabel={`${accessibilityLabel}, ${formattedPrice}`}
    >
      <Text style={[styles.quickLabel, { color: '#fff' }]}>{label}</Text>
      <View style={styles.quickPriceLine}>
        <View style={[
          styles.quickPriceFlash,
          flashDirection && {
            backgroundColor: flashDirection === 'up' ? '#1D4ED8' : '#B91C1C',
          },
        ]}>
          <Text style={[tabular, styles.quickPrice, { color: '#fff' }]}>{formattedPrice}</Text>
          {flashDirection && (
            <Ionicons
              name={flashDirection === 'up' ? 'caret-up' : 'caret-down'}
              size={12}
              color="#fff"
            />
          )}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 54, borderBottomWidth: StyleSheet.hairlineWidth },
  timeframeButton: { width: 40, height: 44, justifyContent: 'center' },
  toolbarSpacer: { flex: 2 },
  toolbarGap: { flex: 1 },
  primaryTools: { flexDirection: 'row', alignItems: 'center' },
  secondaryTools: { flexDirection: 'row', alignItems: 'center' },
  toolbarButton: { width: 48, height: 44, alignItems: 'center', justifyContent: 'center' },
  frames: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  feedStatus: { paddingHorizontal: 10, paddingVertical: 5, borderBottomWidth: StyleSheet.hairlineWidth },
  marketMessage: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  frame: { flex: 1, alignItems: 'center', paddingVertical: 8, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  quickTrade: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: StyleSheet.hairlineWidth },
  quickAction: { flex: 3, justifyContent: 'space-between', alignItems: 'stretch', minHeight: 52, paddingHorizontal: 7, paddingVertical: 3 },
  quickLabel: { fontSize: 10, fontWeight: '600' },
  quickPrice: { alignSelf: 'center', fontSize: 21, fontWeight: '700', lineHeight: 25 },
  quickPriceLine: { alignItems: 'center', justifyContent: 'center', minHeight: 25 },
  quickPriceFlash: { flexDirection: 'row', alignItems: 'center', gap: 2, borderRadius: 2, paddingHorizontal: 2 },
  volumeControl: { flex: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth },
  volumeStep: { width: 36, height: 48, justifyContent: 'center', alignItems: 'center' },
  volumeInput: { flex: 1, minWidth: 36, textAlign: 'center', fontSize: 15, fontWeight: '700' },
  tileGrid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap' },
  tileChart: { width: '50%', height: '50%', borderWidth: StyleSheet.hairlineWidth, position: 'relative' },
  tileInfo: { position: 'absolute', top: 4, left: 4, paddingHorizontal: 4, paddingVertical: 2 },
  chartInfo: { position: 'absolute', top: 4, left: 4, paddingHorizontal: 4, paddingVertical: 2 },
  indicatorLegend: { flexDirection: 'row', justifyContent: 'space-around', padding: 14 },
});

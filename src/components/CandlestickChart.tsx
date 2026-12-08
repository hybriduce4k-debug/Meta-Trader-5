import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { tabular, useColors } from '../theme';
import type { Candle, ChartDrawing, ChartType, DrawingMode, IndicatorId, Order, Position, SymbolName, SymbolTick, Timeframe } from '../types';
import { formatChartTime } from '../utils/format';
import { atr, bollinger, ema, macd, rsi, sma } from '../utils/indicators';

const INITIAL_VISIBLE = 70;
const MIN_VISIBLE = 20;
const MAX_VISIBLE = 140;
const AXIS_W = 64;
const AXIS_H = 20;
const PANE_H = 72;

interface Props {
  candles: Candle[];
  quote: SymbolTick;
  digits: number;
  chartType: ChartType;
  positions: Position[];
  orders: Order[];
  indicators: Record<IndicatorId, boolean>;
  crosshair: boolean;
  symbol: SymbolName;
  timeframe: Timeframe;
  drawingMode: DrawingMode | null;
  drawings: ChartDrawing[];
  onAddDrawing: (drawing: ChartDrawing) => void;
}

interface Level { price: number; color: string; label: string; dash?: string }
type HoverPoint = { x: number; y: number };
type DrawingAnchor = { time: number; price: number };

const pathFor = (values: (number | null)[], x: (index: number) => number, y: (value: number) => number) => {
  let path = '';
  let connected = false;
  values.forEach((value, index) => {
    if (value === null) {
      connected = false;
    } else {
      path += `${connected ? 'L' : 'M'}${x(index)},${y(value)}`;
      connected = true;
    }
  });
  return path;
};

export function CandlestickChart({
  candles, quote, digits, chartType, positions, orders, indicators, crosshair,
  symbol, timeframe, drawingMode, drawings, onAddDrawing,
}: Props) {
  const c = useColors();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [touch, setTouch] = useState<HoverPoint | null>(null);
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE);
  const [panOffset, setPanOffset] = useState(0);
  const [drawingAnchor, setDrawingAnchor] = useState<DrawingAnchor | null>(null);
  const gestureStart = useRef<{ x: number; panOffset: number } | null>(null);

  useEffect(() => {
    setPanOffset(0);
    setDrawingAnchor(null);
    setTouch(null);
  }, [symbol, timeframe]);

  useEffect(() => {
    if (!crosshair) setTouch(null);
  }, [crosshair]);

  useEffect(() => {
    if (!drawingMode) setDrawingAnchor(null);
  }, [drawingMode]);

  const activeCount = Math.max(1, Math.min(visibleCount, candles.length));
  const chartStart = Math.max(0, candles.length - activeCount - panOffset);
  const visible = candles.slice(chartStart, chartStart + activeCount);
  const paneIndicators = (['rsi14', 'macd', 'atr14'] as IndicatorId[]).filter((id) => indicators[id]);
  const plotW = Math.max(size.width - AXIS_W, 1);
  const plotH = Math.max(size.height - AXIS_H - paneIndicators.length * PANE_H, 1);
  const step = plotW / activeCount;
  const x = (index: number) => index * step + step / 2;
  const closes = candles.map((candle) => candle.close);
  const bands = indicators.bollinger20 ? bollinger(closes, 20, 2) : null;
  const overlays = [
    ...(indicators.sma20 ? [{ name: 'SMA 20', color: '#2196F3', values: sma(closes, 20) }] : []),
    ...(indicators.ema50 ? [{ name: 'EMA 50', color: '#F59E0B', values: ema(closes, 50) }] : []),
  ];
  let min = visible.length ? Math.min(...visible.map((candle) => candle.low), quote.bid) : quote.bid;
  let max = visible.length ? Math.max(...visible.map((candle) => candle.high), quote.ask) : quote.ask;

  const levels: Level[] = positions.flatMap((position) => {
    const list: Level[] = [{
      price: position.openPrice,
      color: position.side === 'buy' ? c.accent : c.down,
      label: `${position.side} ${position.lots.toFixed(2)}`,
    }];
    if (position.sl !== undefined) list.push({ price: position.sl, color: '#DC2626', label: 'sl', dash: '8 3 2 3' });
    if (position.tp !== undefined) list.push({ price: position.tp, color: '#16A34A', label: 'tp', dash: '8 3 2 3' });
    return list;
  });
  orders.forEach((order) => {
    const buy = order.type.startsWith('buy');
    levels.push({
      price: order.price,
      color: buy ? c.accent : c.down,
      label: `${order.type.replace('_', ' ')} ${order.lots.toFixed(2)}`,
      dash: '4 3',
    });
    if (order.limitPrice !== undefined) {
      levels.push({ price: order.limitPrice, color: buy ? c.accent : c.down, label: `limit ${order.lots.toFixed(2)}`, dash: '4 3' });
    }
  });
  for (const { price } of levels) {
    const range = max - min || quote.bid * 0.001;
    if (price > min - range && price < max + range) {
      min = Math.min(min, price);
      max = Math.max(max, price);
    }
  }
  const pad = (max - min || quote.bid * 0.001) * 0.06;
  min -= pad;
  max += pad;
  const y = (price: number) => ((max - price) / (max - min)) * plotH;
  const inRange = (price: number) => price > min && price < max;
  const sliced = (values: (number | null)[]) => values.slice(chartStart, chartStart + activeCount);
  const tag = (price: number, color: string, key: string) => (
    <Svg key={key}>
      <Rect x={plotW} y={y(price) - 8} width={AXIS_W} height={16} fill={color} />
      <SvgText x={plotW + 4} y={y(price) + 4} fontSize={10} fill="#fff">{price.toFixed(digits)}</SvgText>
    </Svg>
  );
  const chartPoint = (event: GestureResponderEvent): HoverPoint => ({
    x: Math.min(Math.max(event.nativeEvent.locationX, 0), plotW - 1),
    y: Math.min(Math.max(event.nativeEvent.locationY, 0), plotH),
  });

  const onTouch = (event: GestureResponderEvent) => {
    const point = chartPoint(event);
    if (crosshair) setTouch(point);
    if (drawingMode && gestureStart.current) {
      const start = gestureStart.current;
      if (Math.abs(point.x - start.x) < 10) {
        const index = Math.min(chartStart + Math.floor(point.x / step), candles.length - 1);
        const candle = candles[Math.max(index, 0)];
        if (candle) {
          const anchor = { time: candle.time, price: max - (point.y / plotH) * (max - min) };
          if (drawingMode === 'horizontal') {
            onAddDrawing({ id: `${Date.now()}-${Math.random()}`, symbol, timeframe, type: 'horizontal', price: anchor.price });
          } else if (drawingAnchor) {
            onAddDrawing({
              id: `${Date.now()}-${Math.random()}`,
              symbol,
              timeframe,
              type: 'trendline',
              from: drawingAnchor,
              to: anchor,
            });
            setDrawingAnchor(null);
          } else {
            setDrawingAnchor(anchor);
          }
        }
      }
    }
  };

  const onResponderGrant = (event: GestureResponderEvent) => {
    const point = chartPoint(event);
    gestureStart.current = { x: point.x, panOffset };
    if (crosshair) setTouch(point);
  };

  const onResponderMove = (event: GestureResponderEvent) => {
    const point = chartPoint(event);
    if (crosshair) {
      setTouch(point);
      return;
    }
    if (!drawingMode && gestureStart.current) {
      const delta = Math.round((gestureStart.current.x - point.x) / step);
      const maxOffset = Math.max(0, candles.length - activeCount);
      setPanOffset(Math.min(maxOffset, Math.max(0, gestureStart.current.panOffset + delta)));
    }
  };

  const pickedIndex = crosshair && touch && visible.length
    ? Math.min(Math.floor(touch.x / step), visible.length - 1)
    : -1;
  const picked = pickedIndex >= 0 ? visible[pickedIndex] : null;
  const rsiValues = indicators.rsi14 ? sliced(rsi(closes, 14)) : [];
  const macdValues = indicators.macd ? macd(closes) : null;
  const atrValues = indicators.atr14 ? sliced(atr(candles, 14)) : [];
  const paneValues: { id: IndicatorId; title: string; values: (number | null)[] }[] = [
    ...(indicators.rsi14 ? [{ id: 'rsi14' as const, title: 'RSI 14', values: rsiValues }] : []),
    ...(indicators.macd && macdValues ? [{ id: 'macd' as const, title: 'MACD 12 26 9', values: sliced(macdValues.histogram) }] : []),
    ...(indicators.atr14 ? [{ id: 'atr14' as const, title: 'ATR 14', values: atrValues }] : []),
  ];

  return (
    <View
      style={{ flex: 1, backgroundColor: c.bg }}
      onLayout={(event) => setSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={onResponderGrant}
      onResponderMove={onResponderMove}
      onResponderRelease={(event) => { onTouch(event); gestureStart.current = null; }}
      onResponderTerminate={() => { gestureStart.current = null; }}
    >
      {size.width > 0 && (
        <Svg width={size.width} height={size.height}>
          {[0, 1, 2, 3, 4, 5].map((index) => {
            const price = max - ((max - min) * index) / 5;
            return (
              <Svg key={`h${index}`}>
                <Line x1={0} x2={plotW} y1={y(price)} y2={y(price)} stroke={c.grid} />
                {index > 0 && index < 5 && <SvgText x={plotW + 4} y={y(price) + 4} fontSize={10} fill={c.muted}>{price.toFixed(digits)}</SvgText>}
              </Svg>
            );
          })}
          {[0.16, 0.5, 0.84].map((fraction) => {
            const index = Math.min(Math.floor(visible.length * fraction), visible.length - 1);
            return visible[index] ? (
              <Svg key={`v${index}`}>
                <Line x1={x(index)} x2={x(index)} y1={0} y2={plotH} stroke={c.grid} />
                <SvgText x={x(index)} y={plotH + 14} fontSize={10} fill={c.muted} textAnchor="middle">{formatChartTime(visible[index].time)}</SvgText>
              </Svg>
            ) : null;
          })}
          <Line x1={plotW} x2={plotW} y1={0} y2={plotH} stroke={c.border} />
          <Line x1={0} x2={size.width} y1={plotH} y2={plotH} stroke={c.border} />

          {chartType === 'line' ? (
            <Path d={pathFor(visible.map((candle) => candle.close), x, y)} stroke={c.accent} strokeWidth={1.5} fill="none" />
          ) : visible.map((candle, index) => {
            const color = candle.close >= candle.open ? c.bull : c.bear;
            const top = y(Math.max(candle.open, candle.close));
            return chartType === 'candles' ? (
              <Svg key={candle.time}>
                <Line x1={x(index)} x2={x(index)} y1={y(candle.high)} y2={y(candle.low)} stroke={color} />
                <Rect x={x(index) - step * 0.35} y={top} width={step * 0.7} height={Math.max(y(Math.min(candle.open, candle.close)) - top, 1)} fill={color} />
              </Svg>
            ) : (
              <Svg key={candle.time}>
                <Line x1={x(index)} x2={x(index)} y1={y(candle.high)} y2={y(candle.low)} stroke={color} />
                <Line x1={x(index) - step * 0.3} x2={x(index)} y1={y(candle.open)} y2={y(candle.open)} stroke={color} />
                <Line x1={x(index)} x2={x(index) + step * 0.3} y1={y(candle.close)} y2={y(candle.close)} stroke={color} />
              </Svg>
            );
          })}

          {overlays.map((overlay) => (
            <Path key={overlay.name} d={pathFor(sliced(overlay.values), x, y)} stroke={overlay.color} strokeWidth={1.5} fill="none" />
          ))}
          {bands && ([
            ['BB upper', bands.upper],
            ['BB middle', bands.middle],
            ['BB lower', bands.lower],
          ] as const).map(([name, values], index) => (
            <Path
              key={name}
              d={pathFor(sliced(values), x, y)}
              stroke={index === 1 ? '#9C27B0' : '#CE93D8'}
              strokeWidth={index === 1 ? 1.4 : 1}
              strokeDasharray={index === 1 ? undefined : '3 3'}
              fill="none"
            />
          ))}

          {drawings.filter((drawing) => drawing.symbol === symbol && drawing.timeframe === timeframe).map((drawing) => {
            if (drawing.type === 'horizontal') {
              return inRange(drawing.price)
                ? <Line key={drawing.id} x1={0} x2={plotW} y1={y(drawing.price)} y2={y(drawing.price)} stroke="#7C3AED" strokeWidth={1.5} />
                : null;
            }
            const fromIndex = candles.findIndex((candle) => candle.time === drawing.from.time) - chartStart;
            const toIndex = candles.findIndex((candle) => candle.time === drawing.to.time) - chartStart;
            if (fromIndex < 0 || fromIndex >= visible.length || toIndex < 0 || toIndex >= visible.length) return null;
            return <Line key={drawing.id} x1={x(fromIndex)} y1={y(drawing.from.price)} x2={x(toIndex)} y2={y(drawing.to.price)} stroke="#7C3AED" strokeWidth={1.5} />;
          })}
          {drawingAnchor && (
            <Circle cx={x(Math.max(0, candles.findIndex((candle) => candle.time === drawingAnchor.time) - chartStart))} cy={y(drawingAnchor.price)} r={4} fill="#7C3AED" />
          )}

          {levels.filter((level) => inRange(level.price)).map((level, index) => (
            <Svg key={`l${index}`}>
              <Line x1={0} x2={plotW} y1={y(level.price)} y2={y(level.price)} stroke={level.color} strokeDasharray={level.dash} />
              <SvgText x={4} y={y(level.price) - 3} fontSize={10} fill={level.color}>{level.label}</SvgText>
              {tag(level.price, level.color, 'tag')}
            </Svg>
          ))}
          <Line x1={0} x2={plotW} y1={y(quote.ask)} y2={y(quote.ask)} stroke={c.down} strokeDasharray="4 4" />
          <Line x1={0} x2={plotW} y1={y(quote.bid)} y2={y(quote.bid)} stroke={c.accent} strokeDasharray="4 4" />
          {tag(quote.ask, c.down, 'ask')}
          {tag(quote.bid, c.accent, 'bid')}

          {crosshair && touch && picked && (
            <Svg>
              <Line x1={x(pickedIndex)} x2={x(pickedIndex)} y1={0} y2={plotH} stroke={c.text} />
              <Line x1={0} x2={plotW} y1={touch.y} y2={touch.y} stroke={c.text} />
              {tag(max - (touch.y / plotH) * (max - min), '#374151', 'cross')}
              <Rect x={Math.min(Math.max(x(pickedIndex) - 36, 0), plotW - 72)} y={plotH + 2} width={72} height={16} fill="#374151" />
              <SvgText x={Math.min(Math.max(x(pickedIndex), 36), plotW - 36)} y={plotH + 14} fontSize={10} fill="#fff" textAnchor="middle">
                {formatChartTime(picked.time)}
              </SvgText>
            </Svg>
          )}

          {paneValues.map((pane, paneIndex) => {
            const paneTop = plotH + AXIS_H + paneIndex * PANE_H;
            const values = pane.values;
            let low = pane.id === 'rsi14' ? 0 : Math.min(0, ...values.filter((value): value is number => value !== null));
            let high = pane.id === 'rsi14' ? 100 : Math.max(0, ...values.filter((value): value is number => value !== null));
            if (pane.id === 'macd' && macdValues) {
              const macdLines = [...sliced(macdValues.line), ...sliced(macdValues.signal)]
                .filter((value): value is number => value !== null);
              low = Math.min(low, ...macdLines);
              high = Math.max(high, ...macdLines);
            }
            if (high === low) { high += 1; low -= 1; }
            const innerTop = paneTop + 14;
            const innerHeight = PANE_H - 20;
            const paneY = (value: number) => innerTop + ((high - value) / (high - low)) * innerHeight;
            const zeroY = paneY(pane.id === 'rsi14' ? 50 : 0);
            return (
              <Svg key={pane.id}>
                <Line x1={0} x2={plotW} y1={paneTop} y2={paneTop} stroke={c.border} />
                <SvgText x={4} y={paneTop + 11} fontSize={9} fill={c.muted}>{pane.title}</SvgText>
                {pane.id === 'rsi14' && (
                  <>
                    <Line x1={0} x2={plotW} y1={paneY(70)} y2={paneY(70)} stroke={c.grid} strokeDasharray="3 3" />
                    <Line x1={0} x2={plotW} y1={paneY(30)} y2={paneY(30)} stroke={c.grid} strokeDasharray="3 3" />
                  </>
                )}
                {pane.id === 'macd' && macdValues && sliced(macdValues.histogram).map((value, index) => value === null ? null : (
                  <Line key={`hist${index}`} x1={x(index)} x2={x(index)} y1={zeroY} y2={paneY(value)} stroke={value >= 0 ? c.bull : c.bear} strokeWidth={Math.max(step * 0.5, 1)} />
                ))}
                {pane.id === 'macd' && macdValues ? (
                  <>
                    <Path d={pathFor(sliced(macdValues.line), x, paneY)} stroke="#2196F3" strokeWidth={1} fill="none" />
                    <Path d={pathFor(sliced(macdValues.signal), x, paneY)} stroke="#F59E0B" strokeWidth={1} fill="none" />
                  </>
                ) : (
                  <Path d={pathFor(values, x, paneY)} stroke={pane.id === 'rsi14' ? '#8E24AA' : '#009688'} strokeWidth={1.2} fill="none" />
                )}
              </Svg>
            );
          })}
        </Svg>
      )}

      <View pointerEvents="none" style={styles.legend}>
        {picked && <Text style={[tabular, { color: c.text, fontSize: 12, backgroundColor: c.bg2, padding: 4 }]}>
          O {picked.open.toFixed(digits)}  H {picked.high.toFixed(digits)}  L {picked.low.toFixed(digits)}  C {picked.close.toFixed(digits)}
        </Text>}
        {overlays.map((overlay) => <Text key={overlay.name} style={{ color: overlay.color, fontSize: 11 }}>{overlay.name}</Text>)}
        {bands && <Text style={{ color: '#9C27B0', fontSize: 11 }}>Bollinger Bands (20, 2)</Text>}
        {drawingMode && <Text style={{ color: '#7C3AED', fontSize: 11 }}>{drawingMode === 'horizontal' ? 'Tap chart to add horizontal line' : drawingAnchor ? 'Tap second trendline point' : 'Tap chart to set first trendline point'}</Text>}
      </View>

      <View style={styles.zoomControls}>
        <Pressable accessibilityRole="button" accessibilityLabel="Zoom chart out" onPress={() => setVisibleCount((count) => Math.min(MAX_VISIBLE, count + 10))} style={[styles.zoomButton, { backgroundColor: c.bg2, borderColor: c.border }]}>
          <Text style={{ color: c.text, fontWeight: '700' }}>−</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Reset chart zoom" onPress={() => { setVisibleCount(INITIAL_VISIBLE); setPanOffset(0); }} style={[styles.zoomButton, { backgroundColor: c.bg2, borderColor: c.border }]}>
          <Text style={{ color: c.text, fontSize: 10 }}>Fit</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Zoom chart in" onPress={() => setVisibleCount((count) => Math.max(MIN_VISIBLE, count - 10))} style={[styles.zoomButton, { backgroundColor: c.bg2, borderColor: c.border }]}>
          <Text style={{ color: c.text, fontWeight: '700' }}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { position: 'absolute', left: 4, top: 4 },
  zoomControls: { position: 'absolute', right: 68, top: 8, flexDirection: 'row', gap: 4 },
  zoomButton: { width: 30, height: 28, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 3 },
});

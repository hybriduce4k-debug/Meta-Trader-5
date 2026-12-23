import { useEffect, useState } from 'react';
import { type GestureResponderEvent, StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { tabular, useColors } from '../theme';
import type { Candle, Order, Position, SymbolTick } from '../types';
import { formatChartTime } from '../utils/format';
import { ema, sma } from '../utils/indicators';

const VISIBLE = 70;
const AXIS_W = 64;
const AXIS_H = 20;

export type ChartDrawingTool = 'horizontal' | 'vertical' | 'trend';
export interface ChartDrawingPoint { time: number; price: number }
export type ChartDrawing =
  | { kind: 'horizontal'; price: number }
  | { kind: 'vertical'; time: number }
  | { kind: 'trend'; start: ChartDrawingPoint; end: ChartDrawingPoint };

interface Props {
  candles: Candle[];
  quote: SymbolTick;
  digits: number;
  positions: Position[];
  orders: Order[];
  indicators: { sma20: boolean; ema50: boolean };
  crosshair: boolean;
  drawingTool: ChartDrawingTool | null;
  drawings: ChartDrawing[];
  onDrawingPoint: (point: ChartDrawingPoint) => void;
}

interface Level { price: number; color: string; label: string; dash?: string }

export function CandlestickChart({
  candles, quote, digits, positions, orders, indicators, crosshair,
  drawingTool, drawings, onDrawingPoint,
}: Props) {
  const c = useColors();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [touch, setTouch] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!crosshair) setTouch(null);
  }, [crosshair]);

  const visible = candles.slice(-VISIBLE);
  const plotW = Math.max(size.width - AXIS_W, 1);
  const plotH = Math.max(size.height - AXIS_H, 1);

  const closes = candles.map((k) => k.close);
  const overlays = [
    ...(indicators.sma20 ? [{ name: 'SMA 20', color: '#2196F3', values: sma(closes, 20).slice(-VISIBLE) }] : []),
    ...(indicators.ema50 ? [{ name: 'EMA 50', color: '#F59E0B', values: ema(closes, 50).slice(-VISIBLE) }] : []),
  ];

  let min = Math.min(...visible.map((k) => k.low), quote.bid);
  let max = Math.max(...visible.map((k) => k.high), quote.ask);
  // Include trade levels in the scale unless they are so far away they would flatten the candles.
  const range = max - min || quote.bid * 0.001;
  const levels: Level[] = positions.flatMap((p) => {
    const list: Level[] = [{ price: p.openPrice, color: p.side === 'buy' ? c.accent : c.down, label: `${p.side} ${p.lots.toFixed(2)}` }];
    if (p.sl !== undefined) list.push({ price: p.sl, color: '#DC2626', label: 'sl', dash: '8 3 2 3' });
    if (p.tp !== undefined) list.push({ price: p.tp, color: '#16A34A', label: 'tp', dash: '8 3 2 3' });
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
  });
  const drawingPrices = drawings.flatMap((drawing) => {
    if (drawing.kind === 'horizontal') return [drawing.price];
    if (drawing.kind === 'trend') return [drawing.start.price, drawing.end.price];
    return [];
  });
  for (const price of [...levels.map((level) => level.price), ...drawingPrices]) {
    if (price > min - range && price < max + range) {
      min = Math.min(min, price);
      max = Math.max(max, price);
    }
  }
  const pad = (max - min || range) * 0.06;
  min -= pad;
  max += pad;

  const y = (price: number) => ((max - price) / (max - min)) * plotH;
  const step = plotW / VISIBLE;
  const x = (i: number) => i * step + step / 2;
  const inRange = (price: number) => price > min && price < max;
  const xForTime = (time: number) => {
    let closest = 0;
    for (let i = 1; i < visible.length; i += 1) {
      if (Math.abs(visible[i].time - time) < Math.abs(visible[closest].time - time)) closest = i;
    }
    return x(closest);
  };

  const onTouch = (e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    const touchX = Math.min(Math.max(locationX, 0), plotW - 1);
    const touchY = Math.min(Math.max(locationY, 0), plotH);
    if (drawingTool) {
      const index = Math.min(Math.floor(touchX / step), visible.length - 1);
      onDrawingPoint({
        time: visible[index].time,
        price: max - (touchY / plotH) * (max - min),
      });
      return;
    }
    setTouch({ x: touchX, y: touchY });
  };

  const index = crosshair && touch ? Math.min(Math.floor(touch.x / step), visible.length - 1) : -1;
  const picked = index >= 0 ? visible[index] : null;

  const tag = (price: number, color: string, key: string) => (
    <Svg key={key}>
      <Rect x={plotW} y={y(price) - 8} width={AXIS_W} height={16} fill={color} />
      <SvgText x={plotW + 4} y={y(price) + 4} fontSize={10} fill="#fff">{price.toFixed(digits)}</SvgText>
    </Svg>
  );

  return (
    <View
      style={{ flex: 1, backgroundColor: c.bg }}
      onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
    >
      {size.width > 0 && (
        <Svg width={size.width} height={size.height}>
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const price = max - ((max - min) * i) / 5;
            return (
              <Svg key={`h${i}`}>
                <Line x1={0} x2={plotW} y1={y(price)} y2={y(price)} stroke={c.grid} />
                {i > 0 && i < 5 && <SvgText x={plotW + 4} y={y(price) + 4} fontSize={10} fill={c.muted}>{price.toFixed(digits)}</SvgText>}
              </Svg>
            );
          })}
          {[10, 30, 50].map((i) => visible[i] && (
            <Svg key={`v${i}`}>
              <Line x1={x(i)} x2={x(i)} y1={0} y2={plotH} stroke={c.grid} />
              <SvgText x={x(i)} y={plotH + 14} fontSize={10} fill={c.muted} textAnchor="middle">{formatChartTime(visible[i].time)}</SvgText>
            </Svg>
          ))}
          <Line x1={plotW} x2={plotW} y1={0} y2={plotH} stroke={c.border} />
          <Line x1={0} x2={size.width} y1={plotH} y2={plotH} stroke={c.border} />

          {visible.map((k, i) => {
            const color = k.close >= k.open ? c.bull : c.bear;
            const top = y(Math.max(k.open, k.close));
            return (
              <Svg key={k.time}>
                <Line x1={x(i)} x2={x(i)} y1={y(k.high)} y2={y(k.low)} stroke={color} />
                <Rect x={x(i) - step * 0.35} y={top} width={step * 0.7} height={Math.max(y(Math.min(k.open, k.close)) - top, 1)} fill={color} />
              </Svg>
            );
          })}

          {drawings.map((drawing, i) => {
            if (drawing.kind === 'horizontal') {
              return <Line key={`drawing-${i}`} x1={0} x2={plotW} y1={y(drawing.price)} y2={y(drawing.price)} stroke={c.accent} strokeDasharray="5 3" strokeWidth={1.5} />;
            }
            if (drawing.kind === 'vertical') {
              const xLine = xForTime(drawing.time);
              return <Line key={`drawing-${i}`} x1={xLine} x2={xLine} y1={0} y2={plotH} stroke={c.accent} strokeDasharray="5 3" strokeWidth={1.5} />;
            }
            return (
              <Line
                key={`drawing-${i}`}
                x1={xForTime(drawing.start.time)}
                x2={xForTime(drawing.end.time)}
                y1={y(drawing.start.price)}
                y2={y(drawing.end.price)}
                stroke={c.accent}
                strokeWidth={1.5}
              />
            );
          })}

          {overlays.map((o) => {
            let d = '';
            o.values.forEach((v, i) => {
              if (v !== null) d += `${d ? 'L' : 'M'}${x(i)},${y(v)}`;
            });
            return <Path key={o.name} d={d} stroke={o.color} strokeWidth={1.5} fill="none" />;
          })}

          {levels.filter((l) => inRange(l.price)).map((l, i) => (
            <Svg key={`l${i}`}>
              <Line x1={0} x2={plotW} y1={y(l.price)} y2={y(l.price)} stroke={l.color} strokeDasharray={l.dash} />
              <SvgText x={4} y={y(l.price) - 3} fontSize={10} fill={l.color}>{l.label}</SvgText>
              {tag(l.price, l.color, 'tag')}
            </Svg>
          ))}

          <Line x1={0} x2={plotW} y1={y(quote.ask)} y2={y(quote.ask)} stroke={c.down} strokeDasharray="4 4" />
          <Line x1={0} x2={plotW} y1={y(quote.bid)} y2={y(quote.bid)} stroke={c.accent} strokeDasharray="4 4" />
          {tag(quote.ask, c.down, 'ask')}
          {tag(quote.bid, c.accent, 'bid')}

          {crosshair && touch && picked && (
            <Svg>
              <Line x1={x(index)} x2={x(index)} y1={0} y2={plotH} stroke={c.text} />
              <Line x1={0} x2={plotW} y1={touch.y} y2={touch.y} stroke={c.text} />
              {tag(max - (touch.y / plotH) * (max - min), '#374151', 'cross')}
              <Rect x={Math.min(Math.max(x(index) - 36, 0), plotW - 72)} y={plotH + 2} width={72} height={16} fill="#374151" />
              <SvgText x={Math.min(Math.max(x(index), 36), plotW - 36)} y={plotH + 14} fontSize={10} fill="#fff" textAnchor="middle">
                {formatChartTime(picked.time)}
              </SvgText>
            </Svg>
          )}
        </Svg>
      )}

      <View pointerEvents="none" style={styles.legend}>
        {picked && (
          <Text style={[tabular, { color: c.text, fontSize: 12, backgroundColor: c.bg2, padding: 4 }]}>
            O {picked.open.toFixed(digits)}  H {picked.high.toFixed(digits)}  L {picked.low.toFixed(digits)}  C {picked.close.toFixed(digits)}
          </Text>
        )}
        {overlays.map((o) => <Text key={o.name} style={{ color: o.color, fontSize: 11 }}>{o.name}</Text>)}
      </View>

      {/* Transparent layer so touch coordinates are always relative to the chart. */}
      {(crosshair || drawingTool) && (
        <View
          style={StyleSheet.absoluteFill}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={onTouch}
          onResponderMove={drawingTool ? undefined : onTouch}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ legend: { position: 'absolute', left: 4, top: 40 } });

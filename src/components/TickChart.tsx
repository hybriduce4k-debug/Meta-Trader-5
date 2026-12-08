import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import type { TickPoint } from '../store/useMarketStore';
import { useColors } from '../theme';

export function TickChart({ ticks }: { ticks: TickPoint[] }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const height = 110;
  const min = Math.min(...ticks.map((t) => t.bid));
  const max = Math.max(...ticks.map((t) => t.ask));
  const points = (key: keyof TickPoint) => ticks
    .map((t, i) => `${(i / 59) * width},${6 + ((max - t[key]) / (max - min || 1)) * (height - 12)}`)
    .join(' ');
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height, marginHorizontal: 16 }}>
      {width > 0 && (
        <Svg width={width} height={height}>
          <Polyline points={points('ask')} stroke={c.down} strokeWidth={1.5} fill="none" />
          <Polyline points={points('bid')} stroke={c.accent} strokeWidth={1.5} fill="none" />
        </Svg>
      )}
    </View>
  );
}

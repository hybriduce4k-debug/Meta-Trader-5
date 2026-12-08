import { StyleSheet, Text, View } from 'react-native';
import { Sheet } from './ui';
import { useColors } from '../theme';
import type { SymbolName, SymbolTick } from '../types';
import { INSTRUMENTS } from '../utils/instruments';

interface Props {
  visible: boolean;
  onClose: () => void;
  symbol: SymbolName;
  quote: SymbolTick;
}

export function DepthOfMarketSheet({ visible, onClose, symbol, quote }: Props) {
  const c = useColors();
  const { digits } = INSTRUMENTS[symbol];
  const point = 10 ** -digits;
  const symbolSeed = Array.from(symbol).reduce((seed, character) => seed + character.charCodeAt(0), 0);
  const levels = Array.from({ length: 5 }, (_, index) => {
    const distance = 5 - index;
    const size = ((symbolSeed * 17 + distance * 31) % 90 + 10) / 10;
    return {
      ask: { price: quote.ask + distance * point * 5, size: Number((size + 0.3).toFixed(1)) },
      bid: { price: quote.bid - distance * point * 5, size: Number(size.toFixed(1)) },
    };
  });
  const largest = Math.max(...levels.flatMap((level) => [level.ask.size, level.bid.size]));

  return (
    <Sheet visible={visible} onClose={onClose} title={`${symbol} · Depth of Market`}>
      <View style={[styles.banner, { backgroundColor: c.bg2, borderColor: c.border }]}>
        <Text style={{ color: c.down, fontWeight: '800', fontSize: 11 }}>SIMULATED ORDER BOOK</Text>
        <Text style={{ color: c.muted, fontSize: 11 }}>Synthetic volumes · not broker liquidity</Text>
      </View>
      <View style={styles.header}>
        <Text style={[styles.headerText, { color: c.muted }]}>SIDE</Text>
        <Text style={[styles.headerText, { color: c.muted, textAlign: 'right' }]}>VOLUME</Text>
        <Text style={[styles.headerText, { color: c.muted, textAlign: 'right' }]}>PRICE</Text>
      </View>
      {levels.map(({ ask }) => (
        <DepthRow key={`ask-${ask.price}`} side="ASK" price={ask.price} size={ask.size} largest={largest} digits={digits} />
      ))}
      <View style={[styles.spread, { backgroundColor: c.bg2, borderColor: c.border }]}>
        <Text style={{ color: c.muted, fontSize: 10 }}>Spread</Text>
        <Text style={{ color: c.text, fontSize: 11, fontVariant: ['tabular-nums'] }}>{(quote.ask - quote.bid).toFixed(digits)}</Text>
      </View>
      {levels.slice().reverse().map(({ bid }) => (
        <DepthRow key={`bid-${bid.price}`} side="BID" price={bid.price} size={bid.size} largest={largest} digits={digits} />
      ))}
      <Text style={[styles.footnote, { color: c.muted }]}>Demo data is generated locally. A broker feed is required for executable market depth.</Text>
    </Sheet>
  );
}

function DepthRow({ side, price, size, largest, digits }: { side: 'ASK' | 'BID'; price: number; size: number; largest: number; digits: number }) {
  const c = useColors();
  const color = side === 'ASK' ? c.down : c.accent;
  return (
    <View style={styles.row}>
      <Text style={{ width: 42, color, fontSize: 10, fontWeight: '700' }}>{side}</Text>
      <View style={styles.volumeCell}>
        <View style={[styles.volumeBar, { width: `${(size / largest) * 100}%`, backgroundColor: color }]} />
        <Text style={[styles.volumeText, { color: c.text }]}>{size.toFixed(1)}</Text>
      </View>
      <Text style={{ width: 96, textAlign: 'right', color, fontSize: 12, fontVariant: ['tabular-nums'] }}>{price.toFixed(digits)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { marginHorizontal: 12, marginTop: 10, marginBottom: 8, padding: 10, borderWidth: StyleSheet.hairlineWidth, gap: 3 },
  header: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 6 },
  headerText: { flex: 1, fontSize: 9, fontWeight: '700' },
  row: { minHeight: 34, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 8 },
  volumeCell: { flex: 1, height: 24, justifyContent: 'center', alignItems: 'flex-end' },
  volumeBar: { position: 'absolute', right: 0, height: 24, opacity: 0.16 },
  volumeText: { fontSize: 11, fontVariant: ['tabular-nums'] },
  spread: { marginVertical: 5, paddingVertical: 7, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  footnote: { paddingHorizontal: 16, paddingVertical: 12, fontSize: 10 },
});

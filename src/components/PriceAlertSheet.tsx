import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useMarketStore } from '../store/useMarketStore';
import { useTradingStore } from '../store/useTradingStore';
import { useUiStore } from '../store/useUiStore';
import { tabular, useColors } from '../theme';
import type { AlertDirection, SymbolName } from '../types';
import { parseNumber } from '../utils/format';
import { INSTRUMENTS } from '../utils/instruments';
import { point } from '../utils/math';
import { Button, Sheet } from './ui';

export function PriceAlertSheet({ symbol, onClose }: { symbol: SymbolName | null; onClose: () => void }) {
  const c = useColors();
  const activeSymbol = symbol ?? 'EURUSD';
  const quote = useMarketStore((s) => s.quotes[activeSymbol]);
  const createAlert = useTradingStore((s) => s.createPriceAlert);
  const showToast = useUiStore((s) => s.showToast);
  const [direction, setDirection] = useState<AlertDirection>('above');
  const [price, setPrice] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { digits } = INSTRUMENTS[activeSymbol];
  const offset = point(activeSymbol) * 20;

  useEffect(() => {
    if (!symbol) return;
    setDirection('above');
    setPrice((quote.bid + offset).toFixed(digits));
    setError(null);
  }, [symbol]);

  const chooseDirection = (next: AlertDirection) => {
    setDirection(next);
    setPrice(Math.max(quote.bid + (next === 'above' ? offset : -offset), point(activeSymbol)).toFixed(digits));
    setError(null);
  };

  const save = () => {
    const level = parseNumber(price);
    const result = level === undefined
      ? 'Enter a valid alert price'
      : createAlert({ symbol: activeSymbol, direction, price: level });
    if (result) {
      setError(result);
      return;
    }
    showToast(`${activeSymbol} alert set ${direction} ${level?.toFixed(digits)}`);
    onClose();
  };

  return (
    <Sheet visible={symbol !== null} onClose={onClose} title={`Price alert · ${symbol ?? ''}`}>
      <Text style={{ color: c.muted, textAlign: 'center', paddingTop: 14 }}>
        Current bid: {quote.bid.toFixed(digits)}
      </Text>
      <View style={styles.directions}>
        {(['above', 'below'] as AlertDirection[]).map((option) => (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityState={{ selected: direction === option }}
            onPress={() => chooseDirection(option)}
            style={[styles.direction, { borderColor: direction === option ? c.accent : c.border }]}
          >
            <Text style={{ color: direction === option ? c.accent : c.muted, fontWeight: '700' }}>
              {option === 'above' ? 'Rises above' : 'Falls below'}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={[styles.priceField, { borderColor: c.border }]}>
        <Text style={{ color: c.muted }}>Price</Text>
        <TextInput
          value={price}
          onChangeText={(value) => { setPrice(value); setError(null); }}
          keyboardType="decimal-pad"
          accessibilityLabel="Alert price"
          style={[tabular, styles.input, { color: c.text, borderColor: c.accent }]}
        />
      </View>
      {error && <Text style={{ color: c.down, textAlign: 'center', padding: 8 }}>{error}</Text>}
      <Button label="CREATE ALERT" onPress={save} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  directions: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 16 },
  direction: { flex: 1, alignItems: 'center', paddingVertical: 11, borderWidth: 1, borderRadius: 6 },
  priceField: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 16, marginTop: 16, paddingVertical: 8 },
  input: { width: 150, textAlign: 'right', fontSize: 18, paddingVertical: 6, borderBottomWidth: 2 },
});

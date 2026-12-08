import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { useMarketStore } from '../store/useMarketStore';
import { useTradingStore } from '../store/useTradingStore';
import { useColors } from '../theme';
import type { Position } from '../types';
import { parseNumber } from '../utils/format';
import { INSTRUMENTS } from '../utils/instruments';
import { closingPrice, point } from '../utils/math';
import { Button, PriceField, Sheet } from './ui';

export function ModifyPositionSheet({ position, onClose }: { position: Position | null; onClose: () => void }) {
  const c = useColors();
  const quotes = useMarketStore((s) => s.quotes);
  const modify = useTradingStore((s) => s.modifyPosition);
  const [sl, setSl] = useState('');
  const [tp, setTp] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!position) return;
    const { digits } = INSTRUMENTS[position.symbol];
    setSl(position.sl?.toFixed(digits) ?? '');
    setTp(position.tp?.toFixed(digits) ?? '');
    setError(null);
  }, [position]);

  if (!position) return null;
  const { digits } = INSTRUMENTS[position.symbol];
  const step = point(position.symbol) * 10;
  const price = closingPrice(position, quotes);
  // A first press places the level a sensible distance on the correct side.
  const offset = step * 20 * (position.side === 'buy' ? 1 : -1);

  const save = () => {
    const result = modify(position.id, parseNumber(sl), parseNumber(tp));
    if (result) setError(result);
    else onClose();
  };

  return (
    <Sheet visible onClose={onClose} title={`Modify #${position.id} ${position.side} ${position.lots} ${position.symbol}`}>
      <Text style={{ color: c.muted, textAlign: 'center', padding: 8 }}>Current price {price.toFixed(digits)}</Text>
      <PriceField label="SL" value={sl} onChange={setSl} base={price - offset} step={step} digits={digits} underline="#EF4444" />
      <PriceField label="TP" value={tp} onChange={setTp} base={price + offset} step={step} digits={digits} underline="#2196F3" />
      {error && <Text style={{ color: c.down, textAlign: 'center', paddingTop: 8 }}>{error}</Text>}
      <Button label="MODIFY" onPress={save} />
    </Sheet>
  );
}

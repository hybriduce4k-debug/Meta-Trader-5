import { View } from 'react-native';
import { Text } from './AppText';
import { tabular } from '../theme';
import { splitPrice } from '../utils/format';

export function SplitPriceText({ price, digits, color, scale = 1 }: { price: number; digits: number; color: string; scale?: number }) {
  const { lead, big, pipette } = splitPrice(price, digits);
  // Long prices (BTCUSD, V75) shrink to stay inside their column.
  const k = scale * (lead.length > 5 ? 0.85 : 1);
  const base = [tabular, { color }];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start' }} accessible accessibilityLabel={price.toFixed(digits)}>
      <Text style={[base, { fontSize: 15 * k, lineHeight: 28 * k, marginTop: 3 * k, fontWeight: '600' }]}>{lead}</Text>
      <Text style={[base, { fontSize: 25 * k, lineHeight: 32 * k, fontWeight: '800' }]}>{big}</Text>
      {pipette !== '' && <Text style={[base, { fontSize: 13 * k, lineHeight: 18 * k, fontWeight: '700' }]}>{pipette}</Text>}
    </View>
  );
}

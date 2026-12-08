import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Button, Screen, Sheet, SheetItem, TopBar } from '../components/ui';
import { useTradingStore } from '../store/useTradingStore';
import { useUiStore } from '../store/useUiStore';
import { tabular, useColors } from '../theme';
import { formatDateTime } from '../utils/format';
import { requestLocalNotificationPermission } from '../utils/localNotifications';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

export function JournalScreen() {
  const c = useColors();
  const journal = useTradingStore((s) => s.journal);
  return (
    <Screen>
      <TopBar title="Journal" onBack={goBack} />
      <FlatList
        data={journal}
        keyExtractor={(e) => String(e.id)}
        renderItem={({ item }) => (
          <View style={[styles.row, { borderColor: c.border }]}>
            <Text style={[tabular, { color: c.muted, fontSize: 11 }]}>{formatDateTime(item.time)}</Text>
            <Text style={{ color: c.text }}><Text style={{ fontWeight: '700' }}>{item.source}: </Text>{item.text}</Text>
          </View>
        )}
      />
    </Screen>
  );
}

const NEWS = [
  ['How spreads work', 'The spread is the gap between bid and ask. A new position starts slightly negative by that amount.'],
  ['Margin and leverage', 'Leverage lowers the margin needed to open a trade, but profit and loss still apply to the full position size.'],
  ['Stop Loss and Take Profit', 'These close a position automatically when the price reaches your level.'],
  ['About these prices', 'Every price in this app is randomly generated. It does not reflect any real market.'],
];

const SIMULATED_BULLETINS = [
  ['Practice scenario · EURUSD', 'A hypothetical volatility increase gives learners a reason to compare spread, position size, and stop distance.'],
  ['Practice scenario · XAUUSD', 'A fictional pause near a round-number level can be used to practise chart analysis. This is not a market report or signal.'],
  ['Practice scenario · Risk reminder', 'Economic events can cause fast price changes in real markets. PipLab does not receive an economic calendar or live news feed.'],
];

export function NewsScreen() {
  const c = useColors();
  return (
    <Screen>
      <TopBar title="News" subtitle="Simulated practice feed · no live provider" onBack={goBack} />
      <ScrollView>
        <View style={[styles.row, { backgroundColor: c.bg2, borderColor: c.border }]}>
          <Text style={{ color: c.down, fontWeight: '800', fontSize: 11 }}>SAMPLE CONTENT · NOT LIVE NEWS</Text>
          <Text style={{ color: c.muted }}>Hypothetical training scenarios only. No prices, releases, or recommendations are sourced from real markets.</Text>
        </View>
        {SIMULATED_BULLETINS.map(([title, body]) => (
          <View key={title} style={[styles.row, { borderColor: c.border }]}>
            <Text style={{ color: c.accent, fontSize: 10, fontWeight: '700' }}>SIMULATED</Text>
            <Text style={{ color: c.text, fontWeight: '700' }}>{title}</Text>
            <Text style={{ color: c.muted }}>{body}</Text>
          </View>
        ))}
        {NEWS.map(([title, body]) => (
          <View key={title} style={[styles.row, { borderColor: c.border }]}>
            <Text style={{ color: c.text, fontWeight: '700' }}>{title}</Text>
            <Text style={{ color: c.muted }}>{body}</Text>
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

export function SettingsScreen() {
  const c = useColors();
  const dark = useTradingStore((s) => s.dark);
  const toggleDark = useTradingStore((s) => s.toggleDark);
  const localNotifications = useTradingStore((s) => s.localNotifications);
  const setLocalNotifications = useTradingStore((s) => s.setLocalNotifications);
  const showToast = useUiStore((s) => s.showToast);
  const reset = useTradingStore((s) => s.resetAccount);
  const [confirming, setConfirming] = useState(false);
  const toggleNotifications = async (enabled: boolean) => {
    if (!enabled) {
      setLocalNotifications(false);
      return;
    }
    if (Platform.OS === 'web') {
      showToast('Native local notifications require an iOS or Android build. In-app messages still work.');
      return;
    }
    try {
      const granted = await requestLocalNotificationPermission();
      if (!granted) {
        showToast('Notification permission was not granted. In-app messages still work.');
        return;
      }
      setLocalNotifications(true);
      showToast('Local device notifications enabled for price alerts.');
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      showToast(`Could not enable local notifications: ${detail}`);
    }
  };
  return (
    <Screen>
      <TopBar title="Settings" onBack={goBack} />
      <View style={[styles.row, styles.toggle, { borderColor: c.border }]}>
        <Text style={{ color: c.text, fontSize: 16 }}>Dark Mode</Text>
        <Switch value={dark} onValueChange={toggleDark} accessibilityLabel="Dark mode" />
      </View>
      <View style={[styles.row, styles.toggle, { borderColor: c.border }]}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={{ color: c.text, fontSize: 16 }}>Local price-alert notifications</Text>
          <Text style={{ color: c.muted, fontSize: 11 }}>Device-only · not remote push</Text>
        </View>
        <Switch value={localNotifications} onValueChange={toggleNotifications} accessibilityLabel="Local price-alert notifications" />
      </View>
      <Button label="Reset Demo Account ($10,000)" color={c.down} onPress={() => setConfirming(true)} />
      <Sheet visible={confirming} onClose={() => setConfirming(false)} title="Reset the demo account?">
        <SheetItem label="Reset: erase positions, orders, history and logs" color={c.down} onPress={() => { reset(); setConfirming(false); }} />
        <SheetItem label="Cancel" onPress={() => setConfirming(false)} />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, gap: 2 },
  toggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});

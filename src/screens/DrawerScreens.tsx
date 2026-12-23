import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Text, TextInput } from '../components/AppText';
import { Button, Screen, Sheet, SheetItem, TopBar } from '../components/ui';
import { useMarketStore } from '../store/useMarketStore';
import { useTradingStore } from '../store/useTradingStore';
import { useUiStore } from '../store/useUiStore';
import { tabular, useColors } from '../theme';
import { formatDateTime, formatMoney, parseStartingBalance } from '../utils/format';
import { INITIAL_DEPOSIT, MAX_STARTING_BALANCE, MIN_STARTING_BALANCE } from '../utils/instruments';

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
  ['About these prices', 'Use simulated prices or read-only quotes from a connected desktop MT5 terminal. PipLab account balances and orders always remain simulated.'],
];

export function NewsScreen() {
  const c = useColors();
  return (
    <Screen>
      <TopBar title="News" subtitle="Practice notes — not live market news" onBack={goBack} />
      <ScrollView>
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
  const marketDataMode = useTradingStore((s) => s.marketDataMode);
  const setMarketDataMode = useTradingStore((s) => s.setMarketDataMode);
  const demoBotEnabled = useTradingStore((s) => s.demoBotEnabled);
  const demoBotControlConnected = useTradingStore((s) => s.demoBotControlConnected);
  const demoBotSymbol = useTradingStore((s) => s.demoBotSymbol);
  const demoBotLots = useTradingStore((s) => s.demoBotLots);
  const demoBotMaxPositions = useTradingStore((s) => s.demoBotMaxPositions);
  const setDemoBotEnabled = useTradingStore((s) => s.setDemoBotEnabled);
  const reset = useTradingStore((s) => s.resetAccount);
  const balance = useTradingStore((s) => s.balance);
  const setStartingBalance = useTradingStore((s) => s.setStartingBalance);
  const feedStatus = useMarketStore((s) => s.feedStatus);
  const feedError = useMarketStore((s) => s.feedError);
  const availableSymbols = useMarketStore((s) => s.availableSymbols);
  const showToast = useUiStore((s) => s.showToast);
  const [confirming, setConfirming] = useState(false);
  const [settingBalance, setSettingBalance] = useState(false);
  const [startingBalanceInput, setStartingBalanceInput] = useState('');
  const [balanceError, setBalanceError] = useState('');
  const openBalanceForm = () => {
    setStartingBalanceInput('');
    setBalanceError('');
    setSettingBalance(true);
  };
  const submitStartingBalance = () => {
    const amount = parseStartingBalance(startingBalanceInput);
    if (amount === undefined) {
      setBalanceError(`Enter an amount from $${formatMoney(MIN_STARTING_BALANCE)} to $${formatMoney(MAX_STARTING_BALANCE)} with up to 2 decimal places.`);
      return;
    }
    const error = setStartingBalance(amount);
    if (error) {
      setBalanceError(error);
      return;
    }
    setSettingBalance(false);
    setStartingBalanceInput('');
    showToast(`MT5 starting balance updated to $${formatMoney(amount)}; Deriv sync follows when the bridge is connected`);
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
          <Text style={{ color: c.text, fontSize: 16 }}>MT5 live prices</Text>
          <Text style={{ color: c.muted }}>Quotes come from the connected desktop terminal; orders remain simulated.</Text>
        </View>
        <Switch
          value={marketDataMode === 'mt5'}
          onValueChange={(enabled) => {
            setMarketDataMode(enabled ? 'mt5' : 'simulated');
            showToast(enabled ? 'Using MT5 live prices; orders remain simulated' : 'Using simulated market prices');
          }}
          accessibilityLabel="Use MT5 live prices"
        />
      </View>
      <View style={styles.row}>
        <Text style={{ color: c.text, fontWeight: '700' }}>
          {feedStatus === 'connected'
            ? `MT5 connected · ${availableSymbols.length} supported symbols`
            : feedStatus === 'connecting' ? 'Connecting to MT5…'
              : feedStatus === 'disconnected' ? 'MT5 feed disconnected' : 'Using simulated prices'}
        </Text>
        {feedError ? <Text style={{ color: c.down }}>{feedError}</Text> : null}
        <Text style={{ color: c.muted }}>The local read-only bridge must run on this computer. Only symbols available from MT5 are shown in live mode.</Text>
      </View>
      <View style={styles.row}>
        <Text style={{ color: c.text, fontWeight: '700' }}>Auto Bot</Text>
        <Text style={{ color: c.muted }}>
          {!demoBotControlConnected ? 'Waiting for the local bot control bridge.' : demoBotEnabled ? 'Running — new simulated trades may open.' : 'Paused — open bot trades will settle.'}
        </Text>
        <Text style={{ color: c.muted }}>
          Shared: {demoBotSymbol} · {demoBotLots.toFixed(2)} lots · up to {demoBotMaxPositions} positions
        </Text>
        <Button
          label={!demoBotControlConnected ? 'Bot Bridge Offline' : demoBotEnabled ? 'Pause Auto Bot' : 'Start Auto Bot'}
          color={!demoBotControlConnected ? c.muted : demoBotEnabled ? c.down : c.accent}
          onPress={() => {
            if (!demoBotControlConnected) {
              showToast('Start the local MT5 bridge to control the shared bot');
              return;
            }
            const enabled = !demoBotEnabled;
            setDemoBotEnabled(enabled);
            showToast(enabled ? 'Auto bot started' : 'Auto bot stopped; open bot trades will settle');
          }}
        />
      </View>
      <View style={styles.row}>
        <Text style={{ color: c.text, fontWeight: '700' }}>Shared demo balance</Text>
        <Text style={{ color: c.muted }}>Current: ${formatMoney(balance)} USD</Text>
        <Text style={{ color: c.muted }}>The connected Deriv demo account mirrors this balance.</Text>
      </View>
      <Button label="Set Starting Balance" onPress={openBalanceForm} />
      <Button label={`Reset Demo Account ($${formatMoney(INITIAL_DEPOSIT)})`} color={c.down} onPress={() => setConfirming(true)} />
      <Sheet visible={confirming} onClose={() => setConfirming(false)} title="Reset the demo account?">
        <SheetItem label="Reset: erase positions, orders, history and logs" color={c.down} onPress={() => { reset(); setConfirming(false); }} />
        <SheetItem label="Cancel" onPress={() => setConfirming(false)} />
      </Sheet>
      <Sheet visible={settingBalance} onClose={() => setSettingBalance(false)} title="Set shared starting balance">
        <View style={styles.balanceForm}>
          <Text style={{ color: c.muted }}>
            Sets the exact simulated balance in MT5 and Deriv when the bridge is connected. Open positions and pending orders will be cleared, closed history will be kept, and the auto bot will stop.
          </Text>
          <Text style={{ color: c.text, fontWeight: '700', marginTop: 12 }}>Starting balance (USD)</Text>
          <TextInput
            value={startingBalanceInput}
            onChangeText={(value) => { setStartingBalanceInput(value); setBalanceError(''); }}
            keyboardType="decimal-pad"
            maxLength={13}
            placeholder="e.g. 500.00"
            placeholderTextColor={c.muted}
            accessibilityLabel="Starting balance in US dollars"
            style={[styles.balanceInput, tabular, { color: c.text, borderColor: c.border }]}
          />
          {balanceError ? <Text style={{ color: c.down }}>{balanceError}</Text> : null}
          <Button label="Set Balance for MT5 and Deriv" onPress={submitStartingBalance} />
        </View>
      </Sheet>
    </Screen>
  );
}

const GUIDE_SECTIONS = [
  ['Quotes', 'Choose an instrument and tap its quote to open the available trading actions.'],
  ['Charts', 'Select a symbol and timeframe, then use the chart controls to explore indicators and drawing tools.'],
  ['Trade', 'Review open positions and pending orders. Position actions let you modify or close a trade.'],
  ['History', 'Review closed trades, sort by time, and filter by date range or symbol.'],
  ['Mailbox and Journal', 'Mailbox contains simulator messages; Journal records local account and trading events.'],
];

export function UserGuideScreen() {
  const c = useColors();
  return (
    <Screen>
      <TopBar title="User guide" subtitle="Using the PipLab simulator" onBack={goBack} />
      <ScrollView>
        {GUIDE_SECTIONS.map(([title, body]) => (
          <View key={title} style={[styles.row, { borderColor: c.border }]}>
            <Text style={{ color: c.text, fontWeight: '700' }}>{title}</Text>
            <Text style={{ color: c.muted }}>{body}</Text>
          </View>
        ))}
        <View style={[styles.row, { borderColor: c.border }]}>
          <Text style={{ color: c.text, fontWeight: '700' }}>Demo account</Text>
          <Text style={{ color: c.muted }}>
            MT5 live mode reads prices only. Balances, orders, and trade history remain simulated; PipLab does not place real broker orders or sync a live account.
          </Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

export function AboutScreen() {
  const c = useColors();
  return (
    <Screen>
      <TopBar title="About" subtitle="PipLab · Trading simulator" onBack={goBack} />
      <View style={[styles.row, { borderColor: c.border }]}>
        <Text style={{ color: c.text, fontWeight: '700' }}>PipLab</Text>
        <Text style={{ color: c.muted }}>
          An MT5-inspired mobile trading simulator for learning and practice.
        </Text>
        <Text style={{ color: c.muted }}>
          Quotes can come from the connected desktop MT5 terminal or from the local simulator. PipLab balances and trades are virtual, and the app does not send orders to a broker.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, gap: 2 },
  toggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  balanceForm: { padding: 16, gap: 8 },
  balanceInput: { borderWidth: 1, borderRadius: 6, fontSize: 18, paddingHorizontal: 12, paddingVertical: 10 },
});

import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUiStore } from '../store/useUiStore';
import { useTradingStore } from '../store/useTradingStore';
import { useColors } from '../theme';
import { ACCOUNT, LEVERAGE } from '../utils/instruments';
import { afterSheetCloses, IconButton, Sheet, SheetItem, type IconName } from './ui';

type DrawerItem =
  | { label: string; icon: IconName; href: Href }
  | { label: string; icon: IconName; externalUrl: string }
  | { label: string; icon: IconName; toggleDemoBot: true };

const ITEMS: DrawerItem[] = [
  { label: 'Trade', icon: 'trending-up-outline', href: '/trade' },
  { label: 'Auto trading bot', icon: 'play-circle-outline', toggleDemoBot: true },
  { label: 'News', icon: 'newspaper-outline', href: '/news' },
  { label: 'Mailbox', icon: 'mail-outline', href: '/messages' },
  { label: 'Journal', icon: 'document-text-outline', href: '/journal' },
  { label: 'Settings', icon: 'settings-outline', href: '/settings' },
  { label: 'Economic calendar', icon: 'calendar-outline', externalUrl: 'https://www.mql5.com/en/economic-calendar' },
  { label: 'Traders Community', icon: 'people-outline', externalUrl: 'https://www.mql5.com/en/community' },
  { label: 'MQL5 Algo Trading', icon: 'paper-plane-outline', externalUrl: 'https://www.mql5.com/en/algotrading' },
  { label: 'User guide', icon: 'help-circle-outline', href: '/guide' },
  { label: 'About', icon: 'information-circle-outline', href: '/about' },
];

export function Drawer() {
  const c = useColors();
  const { top } = useSafeAreaInsets();
  const open = useUiStore((s) => s.drawerOpen);
  const setDrawer = useUiStore((s) => s.setDrawer);
  const showToast = useUiStore((s) => s.showToast);
  const demoBotEnabled = useTradingStore((s) => s.demoBotEnabled);
  const setDemoBotEnabled = useTradingStore((s) => s.setDemoBotEnabled);
  const [managingAccounts, setManagingAccounts] = useState(false);
  const close = () => setDrawer(false);
  const openAccountManager = () => {
    close();
    afterSheetCloses(() => setManagingAccounts(true));
  };
  const openExternal = (url: string, label: string) => {
    close();
    afterSheetCloses(() => {
      void Linking.openURL(url).catch((error: unknown) => {
        Alert.alert(`Unable to open ${label}`, error instanceof Error ? error.message : 'Check your internet connection and try again.');
      });
    });
  };

  return (
    <>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <View style={{ flex: 1, flexDirection: 'row' }}>
          <View style={{ width: '80%', maxWidth: 340, flex: 1, backgroundColor: c.bg, paddingTop: top }}>
            <ScrollView>
              <View style={[styles.card, { backgroundColor: c.bg2, borderColor: c.border }]}>
                <View style={styles.accountHeader}>
                  <Ionicons name="person-circle-outline" size={46} color={c.accent} />
                  <View style={styles.accountIdentity}>
                    <Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>{ACCOUNT.name}</Text>
                    <Text style={{ color: c.muted }}>{ACCOUNT.id} · {ACCOUNT.server}</Text>
                  </View>
                  <IconButton icon="search-outline" label="Manage accounts" onPress={openAccountManager} />
                </View>
                <Pressable onPress={openAccountManager} accessibilityRole="button" style={styles.manageAccounts}>
                  <Text style={{ color: c.accent, fontWeight: '600' }}>Manage accounts</Text>
                </Pressable>
                <Text style={{ color: c.muted }}>Leverage 1:{LEVERAGE} · simulated funds</Text>
              </View>
              {ITEMS.map((item) => (
                <SheetItem
                  key={item.label}
                  icon={'toggleDemoBot' in item
                    ? demoBotEnabled ? 'pause-circle-outline' : 'play-circle-outline'
                    : item.icon}
                  label={'toggleDemoBot' in item
                    ? demoBotEnabled ? 'Stop Auto Bot' : 'Start Auto Bot'
                    : item.label}
                  checked={'toggleDemoBot' in item && demoBotEnabled}
                  onPress={() => {
                    if ('toggleDemoBot' in item) {
                      const enabled = !demoBotEnabled;
                      setDemoBotEnabled(enabled);
                      close();
                      showToast(enabled ? 'Auto bot started' : 'Auto bot stopped; open bot trades will settle');
                    } else if ('href' in item) {
                      close();
                      router.navigate(item.href);
                    } else {
                      openExternal(item.externalUrl, item.label);
                    }
                  }}
                />
              ))}
            </ScrollView>
          </View>
          <Pressable style={{ flex: 1, backgroundColor: c.overlay }} onPress={close} accessibilityLabel="Close menu" />
        </View>
      </Modal>
      <Sheet visible={managingAccounts} onClose={() => setManagingAccounts(false)} title="Manage accounts">
        <View style={styles.accountDetails}>
          <Text style={{ color: c.text, fontWeight: '700' }}>{ACCOUNT.name}</Text>
          <Text style={{ color: c.muted }}>{ACCOUNT.id} · {ACCOUNT.server}</Text>
          <Text style={{ color: c.muted, marginTop: 8 }}>
            This demo uses one local simulated account. Broker sign-in and live account sync are not connected.
          </Text>
        </View>
        <SheetItem icon="checkmark-circle-outline" label="Current demo account" checked onPress={() => setManagingAccounts(false)} />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderBottomWidth: 1, overflow: 'hidden' },
  accountHeader: { flexDirection: 'row', alignItems: 'center' },
  accountIdentity: { flex: 1, minWidth: 0 },
  manageAccounts: { paddingLeft: 54, paddingTop: 3, paddingBottom: 8 },
  accountDetails: { padding: 16, gap: 4 },
});

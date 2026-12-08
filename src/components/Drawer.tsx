import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUiStore } from '../store/useUiStore';
import { useColors } from '../theme';
import { ACCOUNT, LEVERAGE } from '../utils/instruments';
import { SheetItem, type IconName } from './ui';

const ITEMS: { label: string; icon: IconName; href: Href }[] = [
  { label: 'Trade', icon: 'trending-up-outline', href: '/trade' },
  { label: 'Community (local demo)', icon: 'chatbubbles-outline', href: '/community' },
  { label: 'News', icon: 'newspaper-outline', href: '/news' },
  { label: 'Mailbox', icon: 'mail-outline', href: '/messages' },
  { label: 'Journal', icon: 'document-text-outline', href: '/journal' },
  { label: 'Settings', icon: 'settings-outline', href: '/settings' },
];

export function Drawer() {
  const c = useColors();
  const { top } = useSafeAreaInsets();
  const open = useUiStore((s) => s.drawerOpen);
  const setDrawer = useUiStore((s) => s.setDrawer);
  const close = () => setDrawer(false);

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={{ width: '80%', maxWidth: 340, backgroundColor: c.bg, paddingTop: top }}>
          <View style={[styles.card, { backgroundColor: c.bg2, borderColor: c.border }]}>
            <View style={styles.ribbon}><Text style={styles.ribbonText}>Demo</Text></View>
            <Ionicons name="person-circle-outline" size={46} color={c.accent} />
            <Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>{ACCOUNT.name}</Text>
            <Text style={{ color: c.muted }}>{ACCOUNT.server} • {ACCOUNT.id}</Text>
            <Text style={{ color: c.muted }}>Leverage 1:{LEVERAGE} · simulated funds</Text>
          </View>
          {ITEMS.map((item) => (
            <SheetItem
              key={item.label}
              icon={item.icon}
              label={item.label}
              onPress={() => { close(); router.navigate(item.href); }}
            />
          ))}
        </View>
        <Pressable style={{ flex: 1, backgroundColor: c.overlay }} onPress={close} accessibilityLabel="Close menu" />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderBottomWidth: 1, overflow: 'hidden' },
  ribbon: { position: 'absolute', top: 12, right: -30, width: 110, backgroundColor: '#16A34A', transform: [{ rotate: '45deg' }], alignItems: 'center', paddingVertical: 3 },
  ribbonText: { color: '#fff', fontWeight: '700', fontSize: 12 },
});

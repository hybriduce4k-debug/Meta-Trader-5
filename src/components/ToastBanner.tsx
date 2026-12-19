import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUiStore } from '../store/useUiStore';
import { useColors } from '../theme';

export function ToastBanner() {
  const c = useColors();
  const toast = useUiStore((s) => s.toast);
  const clearToast = useUiStore((s) => s.clearToast);
  const { top } = useSafeAreaInsets();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => clearToast(toast.id), 2400);
    return () => clearTimeout(timer);
  }, [toast, clearToast]);

  if (!toast) return null;
  return (
    <View pointerEvents="none" style={[styles.container, { top: top + 8 }]}>
      <Text style={[styles.message, { color: c.text, backgroundColor: c.bg2, borderColor: c.border }]}>{toast.message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { position: 'absolute', left: 12, right: 12, alignItems: 'center', zIndex: 10 },
  message: { maxWidth: '100%', overflow: 'hidden', paddingHorizontal: 16, paddingVertical: 11, borderWidth: 1, borderRadius: 10, fontWeight: '700', textAlign: 'center' },
});

import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TextInput } from './AppText';
import { useUiStore } from '../store/useUiStore';
import { fontFamily, tabular, useColors } from '../theme';
import { parseNumber } from '../utils/format';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function IconButton({ icon, onPress, label, color }: { icon: IconName; onPress: () => void; label: string; color?: string }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={styles.iconButton}>
      <Ionicons name={icon} size={23} color={color ?? c.text} />
    </Pressable>
  );
}

/** iOS can freeze if a modal is presented while another is still dismissing. */
export const afterSheetCloses = (action: () => void) => { setTimeout(action, Platform.OS === 'ios' ? 400 : 0); };

export function Screen({ children }: { children: ReactNode }) {
  const c = useColors();
  const { top } = useSafeAreaInsets();
  return <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: top }}>{children}</View>;
}

export function TopBar({ title, subtitle, right, onBack }: { title: string; subtitle?: string; right?: ReactNode; onBack?: () => void }) {
  const c = useColors();
  const setDrawer = useUiStore((s) => s.setDrawer);
  return (
    <View style={[styles.bar, { backgroundColor: c.bg2, borderColor: c.border }]}>
      {onBack
        ? <IconButton icon="arrow-back" label="Back" onPress={onBack} />
        : <IconButton icon="menu" label="Open menu" onPress={() => setDrawer(true)} />}
      <View style={{ flex: 1, marginLeft: 8 }}>
        <Text style={[styles.title, { color: c.text, fontFamily: fontFamily.regular }]} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={{ color: c.muted, fontSize: 10 }}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const c = useColors();
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={{ flex: 1, backgroundColor: c.overlay }} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { backgroundColor: c.bg, paddingBottom: bottom + 8 }]}>
          <Text style={[styles.sheetTitle, { color: c.text, borderColor: c.border }]}>{title}</Text>
          <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function SheetItem({ label, onPress, icon, color, checked }: { label: string; onPress: () => void; icon?: IconName; color?: string; checked?: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.item, { borderColor: c.border }]}>
      {icon && <Ionicons name={icon} size={20} color={color ?? c.muted} style={{ marginRight: 12 }} />}
      <Text style={{ color: color ?? c.text, fontSize: 16, flex: 1 }}>{label}</Text>
      {checked && <Ionicons name="checkmark" size={20} color={c.accent} />}
    </Pressable>
  );
}

export function Button({ label, onPress, color }: { label: string; onPress: () => void; color?: string }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.button, { backgroundColor: color ?? c.accent }]}>
      <Text style={{ color: '#fff', fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

interface FieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** Used when a stepper is pressed on an empty field. */
  base: number;
  step: number;
  digits: number;
  underline?: string;
  editable?: boolean;
}

export function PriceField({ label, value, onChange, base, step, digits, underline, editable = true }: FieldProps) {
  const c = useColors();
  const bump = (dir: 1 | -1) => {
    const current = parseNumber(value);
    const next = current === undefined ? base + dir * step : current + dir * step;
    onChange(Math.max(next, 0).toFixed(digits));
  };
  return (
    <View style={[styles.field, { opacity: editable ? 1 : 0.4 }]}>
      <Text style={{ color: c.muted, width: 44 }}>{label}</Text>
      <IconButton icon="remove" label={`Decrease ${label}`} color={c.accent} onPress={() => editable && bump(-1)} />
      <TextInput
        value={value}
        onChangeText={onChange}
        editable={editable}
        keyboardType="decimal-pad"
        placeholder={`0.${'0'.repeat(digits)}`}
        placeholderTextColor={c.muted}
        accessibilityLabel={label}
        style={[styles.input, tabular, { color: c.text, borderColor: underline ?? c.border }]}
      />
      <IconButton icon="add" label={`Increase ${label}`} color={c.accent} onPress={() => editable && bump(1)} />
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  const c = useColors();
  return <Text style={{ color: c.muted, textAlign: 'center', padding: 32 }}>{text}</Text>;
}

const styles = StyleSheet.create({
  iconButton: { padding: 8 },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 54, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 18 },
  sheet: { borderTopLeftRadius: 14, borderTopRightRadius: 14, maxHeight: '75%' },
  sheetTitle: { fontSize: 16, fontWeight: '700', padding: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  item: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  button: { alignItems: 'center', padding: 14, borderRadius: 6, margin: 16 },
  field: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 2 },
  input: { flex: 1, textAlign: 'center', fontSize: 18, paddingVertical: 6, borderBottomWidth: 2, minWidth: 0 },
});

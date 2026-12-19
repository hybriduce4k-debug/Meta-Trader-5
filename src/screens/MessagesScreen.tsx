import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { Text } from '../components/AppText';
import { Empty, Screen, TopBar } from '../components/ui';
import { useTradingStore } from '../store/useTradingStore';
import { useColors } from '../theme';
import { formatDateTime } from '../utils/format';

export function MessagesScreen() {
  const c = useColors();
  const messages = useTradingStore((s) => s.messages);
  const markRead = useTradingStore((s) => s.markMessagesRead);

  // Mark as read on leaving, so new messages stay highlighted while being viewed.
  useFocusEffect(useCallback(() => () => markRead(), [markRead]));

  return (
    <Screen>
      <TopBar title="Messages" />
      <FlatList
        data={messages}
        keyExtractor={(m) => String(m.id)}
        ListEmptyComponent={<Empty text="No messages." />}
        renderItem={({ item }) => (
          <View style={[styles.row, { borderColor: c.border }]}>
            <Text style={{ color: c.text, fontWeight: item.read ? '500' : '800' }}>{item.read ? '' : '● '}{item.title}</Text>
            <Text style={{ color: c.muted }}>{item.body}</Text>
            <Text style={{ color: c.muted, fontSize: 11 }}>{formatDateTime(item.time)}</Text>
          </View>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({ row: { padding: 14, borderBottomWidth: StyleSheet.hairlineWidth, gap: 3 } });

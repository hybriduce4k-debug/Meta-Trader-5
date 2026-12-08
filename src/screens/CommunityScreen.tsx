import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { CommunityMessage } from '../store/useCommunityStore';
import { useCommunityStore } from '../store/useCommunityStore';
import { useUiStore } from '../store/useUiStore';
import { useColors } from '../theme';
import { formatDateTime } from '../utils/format';
import { Screen, TopBar } from '../components/ui';

export function CommunityScreen() {
  const c = useColors();
  const messages = useCommunityStore((state) => state.messages);
  const sendMessage = useCommunityStore((state) => state.sendMessage);
  const showToast = useUiStore((state) => state.showToast);
  const [draft, setDraft] = useState('');
  const list = useRef<FlatList<CommunityMessage>>(null);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  useEffect(() => {
    list.current?.scrollToEnd({ animated: true });
  }, [messages.length]);

  const send = () => {
    const error = sendMessage(draft);
    if (error) {
      showToast(error);
      return;
    }
    setDraft('');
  };

  return (
    <Screen>
      <TopBar title="Community Chat" subtitle="Local demo room · no community service connected" onBack={goBack} />
      <View style={[styles.notice, { backgroundColor: c.bg2, borderColor: c.border }]}>
        <Text style={{ color: c.muted, fontSize: 11 }}>SIMULATED COMMUNITY · Messages are private to this device.</Text>
      </View>
      <FlatList
        ref={list}
        data={messages}
        keyExtractor={(message) => String(message.id)}
        contentContainerStyle={styles.messageList}
        renderItem={({ item }) => <MessageBubble message={item} />}
      />
      <View style={[styles.composer, { backgroundColor: c.bg2, borderColor: c.border }]}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={send}
          placeholder="Write a local demo message"
          placeholderTextColor={c.muted}
          maxLength={400}
          returnKeyType="send"
          accessibilityLabel="Chat message"
          style={[styles.input, { color: c.text, borderColor: c.border }]}
        />
        <Pressable onPress={send} accessibilityRole="button" accessibilityLabel="Send message" style={[styles.send, { backgroundColor: c.accent }]}>
          <Text style={styles.sendText}>Send</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

function MessageBubble({ message }: { message: CommunityMessage }) {
  const c = useColors();
  return (
    <View style={[styles.bubble, message.mine ? styles.mine : styles.theirs, { backgroundColor: message.mine ? c.accent : c.bg2, borderColor: c.border }]}>
      <Text style={{ color: message.mine ? '#fff' : c.accent, fontSize: 11, fontWeight: '700' }}>{message.author}</Text>
      <Text style={{ color: message.mine ? '#fff' : c.text }}>{message.body}</Text>
      <Text style={{ color: message.mine ? '#E6F0FF' : c.muted, fontSize: 10, textAlign: 'right' }}>{formatDateTime(message.time)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { padding: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  messageList: { padding: 12, gap: 10 },
  bubble: { maxWidth: '84%', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 10, gap: 4 },
  mine: { alignSelf: 'flex-end' },
  theirs: { alignSelf: 'flex-start' },
  composer: { flexDirection: 'row', alignItems: 'center', padding: 8, gap: 8, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: 40, borderWidth: StyleSheet.hairlineWidth, borderRadius: 5, paddingHorizontal: 10 },
  send: { paddingHorizontal: 14, paddingVertical: 11, borderRadius: 5 },
  sendText: { color: '#fff', fontWeight: '700' },
});

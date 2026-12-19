import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Text, TextInput } from './AppText';
import { useColors } from '../theme';

type DemoBridgeSignInProps = {
  error: string | null;
  loading: boolean;
  onSignIn: (email: string, password: string) => Promise<void>;
};

export function DemoBridgeSignIn({ error, loading, onSignIn }: DemoBridgeSignInProps) {
  const c = useColors();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: c.bg }}>
      <View style={{ width: '100%', maxWidth: 360, alignSelf: 'center', gap: 12 }}>
        <Text style={{ color: c.text, fontSize: 24, fontWeight: '700' }}>Sign in to Demo sync</Text>
        <Text style={{ color: c.muted }}>
          Use the Supabase account authorized for the shared PipLab and Deriv demo balance.
        </Text>
        <TextInput
          accessibilityLabel="Email"
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          placeholder="Email"
          placeholderTextColor={c.muted}
          value={email}
          onChangeText={setEmail}
          style={{ borderColor: c.border, borderWidth: 1, borderRadius: 8, color: c.text, padding: 12 }}
        />
        <TextInput
          accessibilityLabel="Password"
          autoCapitalize="none"
          autoComplete="current-password"
          placeholder="Password"
          placeholderTextColor={c.muted}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          style={{ borderColor: c.border, borderWidth: 1, borderRadius: 8, color: c.text, padding: 12 }}
        />
        {error ? <Text accessibilityRole="alert" style={{ color: c.down }}>{error}</Text> : null}
        <Pressable
          accessibilityRole="button"
          disabled={loading || !email.trim() || !password}
          onPress={() => { void onSignIn(email.trim(), password); }}
          style={{
            alignItems: 'center',
            backgroundColor: c.accent,
            borderRadius: 8,
            opacity: loading || !email.trim() || !password ? 0.6 : 1,
            padding: 13,
          }}
        >
          {loading
            ? <ActivityIndicator color="#FFFFFF" />
            : <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Sign in</Text>}
        </Pressable>
      </View>
    </View>
  );
}

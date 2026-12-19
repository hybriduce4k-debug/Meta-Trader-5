import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Platform, View, useWindowDimensions } from 'react-native';
import { RobotoCondensed_400Regular, RobotoCondensed_700Bold, useFonts } from '@expo-google-fonts/roboto-condensed';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Drawer } from '../components/Drawer';
import { DemoBridgeSignIn } from '../components/DemoBridgeSignIn';
import { ToastBanner } from '../components/ToastBanner';
import { useDemoBridgeAuth } from '../store/demoBridgeAuth';
import { useMarketEngine } from '../store/useMarketEngine';
import { getBridgeUrl, useTradexBridge } from '../store/useTradexBridge';
import { useTradingStore } from '../store/useTradingStore';
import { useColors } from '../theme';

export default function RootLayout() {
  const ready = useMarketEngine();
  const bridgeAuth = useDemoBridgeAuth(getBridgeUrl());
  useTradexBridge(ready, bridgeAuth.authenticated, bridgeAuth.expireSession);
  const [fontsLoaded, fontError] = useFonts({ RobotoCondensed_400Regular, RobotoCondensed_700Bold });
  if (fontError) throw fontError;
  const dark = useTradingStore((s) => s.dark);
  const c = useColors();
  const { width, height } = useWindowDimensions();
  const desktopWeb = Platform.OS === 'web' && width > 500;
  const app = desktopWeb
    ? {
        flex: 1 as const,
        width: '100%' as const,
        maxWidth: 440,
        height,
        backgroundColor: c.bg,
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderColor: c.border,
        overflow: 'hidden' as const,
      }
    : { flex: 1 as const, backgroundColor: c.bg };
  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, alignItems: desktopWeb ? 'center' : undefined, backgroundColor: desktopWeb ? dark ? '#0B0D10' : '#F3F4F6' : c.bg }}>
        <View style={app}>
          <StatusBar style={dark ? 'light' : 'dark'} />
          {ready && fontsLoaded ? (
            bridgeAuth.required && bridgeAuth.loading
              ? <View style={{ flex: 1, justifyContent: 'center', backgroundColor: c.bg }}><ActivityIndicator color={c.accent} /></View>
              : bridgeAuth.required && !bridgeAuth.authenticated
                ? <DemoBridgeSignIn error={bridgeAuth.error} loading={bridgeAuth.loading} onSignIn={bridgeAuth.signIn} />
                : <>
                    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
                      <Stack.Screen name="(tabs)" />
                      <Stack.Screen name="order" options={{ presentation: 'modal' }} />
                    </Stack>
                    <Drawer />
                    <ToastBanner />
                  </>
          ) : (
            <View style={{ flex: 1, justifyContent: 'center', backgroundColor: c.bg }}>
              <ActivityIndicator color={c.accent} />
            </View>
          )}
        </View>
      </View>
    </SafeAreaProvider>
  );
}

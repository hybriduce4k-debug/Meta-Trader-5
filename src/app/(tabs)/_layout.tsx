import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { Platform } from 'react-native';
import { useColors } from '../../theme';

export default function TabsLayout() {
  const c = useColors();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: {
          backgroundColor: c.bg2,
          borderTopColor: 'transparent',
          borderColor: c.border,
          borderWidth: 1,
          borderRadius: 30,
          marginHorizontal: 10,
          marginBottom: 8,
          paddingTop: 4,
          paddingBottom: Platform.OS === 'web' ? 4 : undefined,
          height: 72,
          minHeight: 72,
        },
        tabBarActiveBackgroundColor: 'rgba(33,150,243,0.12)',
        tabBarItemStyle: { borderRadius: 24, marginHorizontal: 2 },
        tabBarLabelStyle: { fontFamily: 'RobotoCondensed_700Bold', fontSize: 11, lineHeight: 13 },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Quotes', tabBarIcon: ({ color, size }) => <Ionicons name="list" color={color} size={size} /> }} />
      <Tabs.Screen name="charts" options={{ title: 'Charts', tabBarIcon: ({ color, size }) => <MaterialCommunityIcons name="chart-waterfall" color={color} size={size} /> }} />
      <Tabs.Screen name="trade" options={{ title: 'Trade', tabBarIcon: ({ color, size }) => <Ionicons name="trending-up" color={color} size={size} /> }} />
      <Tabs.Screen name="history" options={{ title: 'History', tabBarIcon: ({ color, size }) => <Ionicons name="time-outline" color={color} size={size} /> }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: ({ color, size }) => <Ionicons name="settings-outline" color={color} size={size} /> }} />
      <Tabs.Screen
        name="messages"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}

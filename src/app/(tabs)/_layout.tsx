import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { Platform, useWindowDimensions } from 'react-native';
import { useTradingStore } from '../../store/useTradingStore';
import { useColors } from '../../theme';

export default function TabsLayout() {
  const c = useColors();
  const { width, height } = useWindowDimensions();
  const chartLandscape = Platform.OS !== 'web' && width > height && height < 600;
  const unread = useTradingStore((s) => s.messages.filter((m) => !m.read).length);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: {
          backgroundColor: c.bg2,
          borderTopColor: c.border,
          paddingTop: 4,
          paddingBottom: Platform.OS === 'web' ? 4 : undefined,
          minHeight: 56,
        },
        tabBarLabelStyle: { fontSize: 11, lineHeight: 13 },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Quotes', tabBarIcon: ({ color, size }) => <Ionicons name="list" color={color} size={size} /> }} />
      <Tabs.Screen name="charts" options={{ title: 'Charts', tabBarStyle: chartLandscape ? { display: 'none' } : undefined, tabBarIcon: ({ color, size }) => <MaterialCommunityIcons name="chart-waterfall" color={color} size={size} /> }} />
      <Tabs.Screen name="trade" options={{ title: 'Trade', tabBarIcon: ({ color, size }) => <Ionicons name="trending-up" color={color} size={size} /> }} />
      <Tabs.Screen name="history" options={{ title: 'History', tabBarIcon: ({ color, size }) => <Ionicons name="time-outline" color={color} size={size} /> }} />
      <Tabs.Screen
        name="messages"
        options={{
          title: 'Messages',
          tabBarBadge: unread > 0 ? unread : undefined,
          tabBarIcon: ({ color, size }) => <Ionicons name="chatbubble-outline" color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}

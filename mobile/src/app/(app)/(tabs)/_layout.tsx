import { Tabs } from 'expo-router/tabs';
import { Text } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

const icon = (emoji: string) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.5 }}>{emoji}</Text>;
  };

export default function TabsLayout() {
  const c = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.textSecondary,
        tabBarStyle: { backgroundColor: c.background, borderTopColor: c.border },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('💞') }} />
      <Tabs.Screen name="explore" options={{ title: 'Explore', tabBarIcon: icon('🗺️') }} />
      <Tabs.Screen name="plans" options={{ title: 'Plans', tabBarIcon: icon('📅') }} />
    </Tabs>
  );
}

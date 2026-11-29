import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Tabs } from 'expo-router/tabs';
import type { ColorValue } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

const icon = (name: SymbolViewProps['name']) =>
  function TabIcon({ color }: { color: ColorValue }) {
    return <SymbolView name={name} tintColor={color} size={24} />;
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
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon({ ios: 'house', android: 'home', web: 'home' }) }} />
      <Tabs.Screen name="explore" options={{ title: 'Explore', tabBarIcon: icon({ ios: 'map', android: 'map', web: 'map' }) }} />
      <Tabs.Screen name="plans" options={{ title: 'Plans', tabBarIcon: icon({ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }) }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon({ ios: 'person', android: 'person', web: 'person' }) }} />
    </Tabs>
  );
}

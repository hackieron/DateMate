import { Tabs } from 'expo-router/tabs';

import { FloatingTabBar, TAB_BAR_SPACE, TabBarSpace } from '@/components/floating-tab-bar';

export default function TabsLayout() {
  return (
    <TabBarSpace.Provider value={TAB_BAR_SPACE}>
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <FloatingTabBar {...props} />}>
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="explore" options={{ title: 'Explore' }} />
        <Tabs.Screen name="saved" options={{ title: 'Saved' }} />
        <Tabs.Screen name="profile" options={{ title: 'Settings' }} />
      </Tabs>
    </TabBarSpace.Provider>
  );
}

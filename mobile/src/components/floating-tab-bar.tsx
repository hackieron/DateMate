import { router } from 'expo-router';
import type { Tabs } from 'expo-router/tabs';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { createContext, useContext, useEffect, useState, type ComponentProps } from 'react';
import { Keyboard, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassFill } from '@/components/glass';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const BAR_HEIGHT = 68;
/** How far the hump holding the add button rises above the bar. */
const LIFT = 30;
const HUMP = 72;
const ADD = 58;
const GAP = 12;

/**
 * The room the floating bar takes above the bottom safe area. It's 0 outside the tabs,
 * so screens can always pad by it.
 */
export const TabBarSpace = createContext(0);
export const useTabBarSpace = () => useContext(TabBarSpace);
export const TAB_BAR_SPACE = BAR_HEIGHT + LIFT + GAP;

const ICONS: Record<string, SymbolViewProps['name']> = {
  index: { ios: 'house', android: 'home', web: 'home' },
  explore: { ios: 'map', android: 'map', web: 'map' },
  saved: { ios: 'heart', android: 'favorite', web: 'favorite' },
  profile: { ios: 'gearshape', android: 'settings', web: 'settings' },
};

/** The bottom navigation: floats over the screen, with "new date plan" raised in the middle. */
export function FloatingTabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOpen();

  // Otherwise it can ride up on the keyboard and cover what's being typed.
  if (keyboard) return null;

  const tabs = state.routes.map((route, index) => {
    const focused = state.index === index;
    const label = descriptors[route.key].options.title ?? route.name;
    const color = focused ? c.primary : c.textSecondary;
    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityLabel={label}
        aria-selected={focused}
        onPress={() => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        }}
        style={({ pressed }) => ({
          flex: 1, height: BAR_HEIGHT, alignItems: 'center', justifyContent: 'flex-end', gap: 3,
          paddingBottom: 7, opacity: pressed ? 0.6 : 1,
        })}>
        <SymbolView name={ICONS[route.name]} tintColor={color} size={24} />
        <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color, fontSize: 11, lineHeight: 15, fontWeight: focused ? '800' : '500' }}>
          {label}
        </Text>
        {/* An underline as well as the color, so the open tab doesn't rely on color. */}
        <View style={{ width: 28, height: 3, borderRadius: Radius.pill, backgroundColor: focused ? c.primary : 'transparent' }} />
      </Pressable>
    );
  });

  return (
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: GAP, paddingBottom: insets.bottom + GAP }}>
      <View pointerEvents="box-none" style={{ height: BAR_HEIGHT + LIFT, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        {/* Only the part of the hump above the bar is drawn: see-through layers must not overlap. */}
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' }}>
          <View style={{ width: HUMP, height: LIFT, overflow: 'hidden' }}>
            <View
              style={{
                width: HUMP, height: HUMP, borderRadius: HUMP / 2, overflow: 'hidden',
                borderWidth: 1, borderColor: c.glassEdge,
              }}>
              <GlassFill live />
            </View>
          </View>
        </View>
        <View
          pointerEvents="none"
          style={{
            position: 'absolute', left: 0, right: 0, bottom: 0, height: BAR_HEIGHT, borderRadius: 26,
            borderWidth: 1, borderColor: c.glassEdge, overflow: 'hidden',
          }}>
          <GlassFill live />
        </View>

        <View
          pointerEvents="box-none"
          accessibilityRole="tablist"
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', paddingHorizontal: Spacing.one }}>
          {tabs.slice(0, 2)}
          {/* Keeps the middle clear for the add button. */}
          <View pointerEvents="none" style={{ flex: 1, height: BAR_HEIGHT, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 13 }}>
            <Text aria-hidden numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color: c.primary, fontSize: 11, lineHeight: 15, fontWeight: '800' }}>
              New plan
            </Text>
          </View>
          {tabs.slice(2)}
        </View>

        <View pointerEvents="box-none" style={{ position: 'absolute', top: (HUMP - ADD) / 2, left: 0, right: 0, alignItems: 'center' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="New date plan"
            onPress={() => router.push('/plan/new')}
            style={({ pressed }) => ({
              width: ADD, height: ADD, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
              backgroundColor: c.primary, opacity: pressed ? 0.8 : 1,
            })}>
            <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} tintColor={c.primaryText} size={30} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const shown = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return open;
}

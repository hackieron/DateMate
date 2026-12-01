import { router } from 'expo-router';
import type { Tabs } from 'expo-router/tabs';
import type { SymbolViewProps } from 'expo-symbols';
import { createContext, useContext, useEffect, useState, type ComponentProps } from 'react';
import { Keyboard, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassFill } from '@/components/glass';
import { ADD_OUTER, JellyAddButton, LiquidBlob, TabButton } from '@/components/tab-bar-jelly';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const BAR_HEIGHT = 64;
/** How far the add button and the gap around it rise above the bar. */
const LIFT = 26;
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
  partner: { ios: 'person.2', android: 'group', web: 'group' },
};

/** The bottom navigation: floats over the screen, with "new date plan" raised in the middle. */
export function FloatingTabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOpen();
  const [width, setWidth] = useState(0);

  // Otherwise it can ride up on the keyboard and cover what's being typed.
  if (keyboard) return null;

  const tabs = state.routes.map((route, index) => {
    const focused = state.index === index;
    const label = descriptors[route.key].options.title ?? route.name;
    return (
      <TabButton
        // By name: a route's key can change on its first visit, which would rebuild the button mid-bounce.
        key={route.name}
        label={label}
        icon={ICONS[route.name]}
        focused={focused}
        height={BAR_HEIGHT}
        onPress={() => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        }}
      />
    );
  });

  // The middle of the five places is the add button's.
  const place = state.index < 2 ? state.index : state.index + 1;
  const slot = width > 0 ? (width - Spacing.one * 2) / 5 : 0;

  return (
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: GAP, paddingBottom: insets.bottom + GAP }}>
      <View
        pointerEvents="box-none"
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ height: BAR_HEIGHT + LIFT, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <View
          pointerEvents="none"
          style={{
            position: 'absolute', left: 0, right: 0, bottom: 0, height: BAR_HEIGHT, borderRadius: 26,
            borderWidth: 1, borderColor: c.glassEdge, overflow: 'hidden',
          }}>
          <GlassFill live />
        </View>

        {slot > 0 ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: BAR_HEIGHT }}>
            <LiquidBlob index={place} slot={slot} inset={Spacing.one} height={BAR_HEIGHT} />
          </View>
        ) : null}

        <View
          pointerEvents="box-none"
          accessibilityRole="tablist"
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', paddingHorizontal: Spacing.one }}>
          {tabs.slice(0, 2)}
          {/* Keeps the middle clear for the add button. */}
          <View pointerEvents="none" style={{ flex: 1 }} />
          {tabs.slice(2)}
        </View>

        <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: ADD_OUTER, alignItems: 'center' }}>
          <JellyAddButton label="New date plan" onPress={() => router.push('/plan/new')} />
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

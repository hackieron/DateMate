import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';

import { ArrowButton, AuthLink, AuthScreen, COLUMN, Logo } from '@/components/auth-ui';
import { Brand, Radius, Spacing } from '@/constants/theme';
import { getApiUrl } from '@/lib/api';

const SLIDES = [
  {
    lead: 'Plan Together',
    accent: 'Make It Special',
    body: 'Create plans, discover places, and build more memories together with DateMate.',
  },
  {
    lead: 'Find Your Spot',
    accent: 'Close To You',
    body: 'Browse date spots on the map, with price estimates and the interests you share.',
  },
  {
    lead: 'Let AI Help',
    accent: 'Build The Day',
    body: 'Get a schedule with stops and travel times, then adjust it together.',
  },
];

export default function Welcome() {
  const { width } = useWindowDimensions();
  // Measured, because the column is narrower than a wide browser window.
  const [pageWidth, setPageWidth] = useState(Math.min(width, COLUMN.maxWidth));
  const [page, setPage] = useState(0);
  const pager = useRef<ScrollViewInstance>(null);

  const goTo = (i: number) => {
    setPage(i);
    pager.current?.scrollTo({ x: i * pageWidth, animated: true });
  };

  return (
    <AuthScreen>
      <View style={{ flexGrow: 1, justifyContent: 'center', paddingVertical: Spacing.four }}>
        <View style={{ alignItems: 'center' }}>
          <Logo size={250} />
        </View>

        <View onLayout={(e) => setPageWidth(e.nativeEvent.layout.width)}>
          <ScrollView
            ref={pager}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            style={{ flexGrow: 0 }}
            scrollEventThrottle={16}
            onScroll={(e) => {
              const i = Math.round(e.nativeEvent.contentOffset.x / pageWidth);
              if (i !== page && i >= 0 && i < SLIDES.length) setPage(i);
            }}>
            {SLIDES.map((s) => (
              <View key={s.lead} style={{ width: pageWidth, paddingHorizontal: Spacing.five, gap: Spacing.three }}>
                <Text accessibilityRole="header" style={{ fontSize: 30, lineHeight: 40, fontWeight: '800', textAlign: 'center', color: Brand.ink }}>
                  {s.lead}
                  {'\n'}
                  <Text style={{ color: Brand.accent }}>{s.accent}</Text>
                </Text>
                <Text style={{ fontSize: 16, lineHeight: 25, textAlign: 'center', color: Brand.muted }}>{s.body}</Text>
              </View>
            ))}
          </ScrollView>
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: Spacing.two }}>
          {SLIDES.map((s, i) => (
            <Pressable
              key={s.lead}
              accessibilityRole="button"
              accessibilityLabel={`Show slide ${i + 1} of ${SLIDES.length}`}
              accessibilityState={{ selected: i === page }}
              onPress={() => goTo(i)}
              // 28 wide so the dots sit close; hitSlop makes up the touch height.
              hitSlop={8}
              style={{ width: 28, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 10, height: 10, borderRadius: Radius.pill, backgroundColor: i === page ? Brand.accent : Brand.dotIdle }} />
            </Pressable>
          ))}
        </View>
      </View>

      <View style={{ paddingHorizontal: Spacing.four, paddingBottom: Spacing.three, gap: Spacing.two }}>
        <ArrowButton title="Start Your Journey" deep onPress={() => router.push('/sign-up')} />
        <AuthLink lead="Already have an account?" action="Sign In" onPress={() => router.push('/sign-in')} />
        <AuthLink lead={`Server: ${new URL(getApiUrl()).host}`} action="Change" onPress={() => router.push('/server')} />
      </View>
    </AuthScreen>
  );
}

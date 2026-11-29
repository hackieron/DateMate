import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Linking, Platform, Text, View } from 'react-native';

import { AddToPlan } from '@/components/add-to-plan';
import { PlaceGallery } from '@/components/place-gallery';
import { BackHeader, Body, Button, Card, Chip, ChipRow, ErrorText, Field, LoadFailed, Screen, SectionTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import { formatPrice, googleMapsUrl, peso, usePlace,useReportPrice, useToggleFavorite } from '@/lib/places';

const SETTING = { indoor: '🏠 Indoor', outdoor: '🌳 Outdoor', both: '🏠🌳 Indoor & outdoor' } as const;
const SOURCE = {
  reports: 'Based on what people paid',
  osm: 'From the map listing',
  brand: 'Typical for this chain',
  category: 'Typical for this kind of place',
} as Record<string, string>;

export default function PlaceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const placeId = Number(id);
  const c = useTheme();
  const details = usePlace(placeId);
  const favorite = useToggleFavorite(placeId);
  const report = useReportPrice(placeId);
  const [amount, setAmount] = useState('');

  if (details.isLoading) {
    return (
      <Screen>
        <ActivityIndicator />
      </Screen>
    );
  }
  if (!details.data) {
    return (
      <Screen top>
        <BackHeader title="Place" onBack={router.back} />
        <LoadFailed
          message={details.error instanceof ApiError ? details.error.message : "Couldn't load this place."}
          onRetry={() => details.refetch()}
        />
      </Screen>
    );
  }

  const d = details.data;
  const p = d.place;
  const price = formatPrice(p.price);
  const directions = Platform.select({
    ios: `http://maps.apple.com/?daddr=${p.lat},${p.lng}`,
    android: `geo:${p.lat},${p.lng}?q=${p.lat},${p.lng}(${encodeURIComponent(p.name)})`,
    default: `https://www.openstreetmap.org/directions?to=${p.lat},${p.lng}`,
  });

  return (
    <Screen top>
      <BackHeader title="" onBack={router.back} />

      <PlaceGallery details={d} />
      <Button title="See photos on Google Maps" variant="secondary" onPress={() => Linking.openURL(googleMapsUrl(p))} />

      <View style={{ gap: Spacing.one }}>
        <Text style={{ fontSize: 40 }}>{p.category.emoji}</Text>
        <Text style={{ color: c.text, fontSize: 26, fontWeight: '900' }}>{p.name}</Text>
        <Body muted>{[p.cuisine ?? p.category.label, p.address, p.city].filter(Boolean).join(' · ')}</Body>
        <View style={{ flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' }}>
          {p.open_now !== null ? (
            <Text style={{ color: p.open_now ? c.success : c.danger, fontWeight: '700' }}>
              {p.open_now ? 'Open now' : 'Closed now'}
            </Text>
          ) : (
            <Text style={{ color: c.textSecondary }}>Hours unknown</Text>
          )}
          {p.today_hours ? <Text style={{ color: c.textSecondary }}>Today: {p.today_hours}</Text> : null}
        </View>
      </View>

      <Button
        title={p.favorite && d.saved_by_me ? '♥ Saved' : '♡ Save for a date'}
        variant={d.saved_by_me ? 'secondary' : 'primary'}
        loading={favorite.isPending}
        onPress={() => favorite.mutate(!d.saved_by_me)}
      />
      {d.saved_by_others.length ? <Body muted>💞 {names(d.saved_by_others)} saved this too.</Body> : null}

      <AddToPlan placeId={p.id} />

      <Card>
        <SectionTitle hint={p.price ? SOURCE[p.price.source] : undefined}>
          {price ? `Cost: ${price}` : 'Cost unknown'}
        </SectionTitle>
        <Body muted>{SETTING[p.setting]}</Body>
      </Card>

      {d.good_for.length ? (
        <Card>
          <SectionTitle>Good for</SectionTitle>
          <ChipRow>
            {d.good_for.map((i) => (
              <Chip key={i.slug} label={`${i.emoji} ${i.name}`} />
            ))}
          </ChipRow>
          {d.facts.length ? <Body muted>{d.facts.join(' · ')}</Body> : null}
        </Card>
      ) : null}

      {d.hours ? (
        <Card>
          <SectionTitle>Opening hours</SectionTitle>
          {d.hours.map((h) => (
            <View key={h.day} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: c.text, fontWeight: '600' }}>{h.day}</Text>
              <Text style={{ color: c.textSecondary }}>{h.hours}</Text>
            </View>
          ))}
        </Card>
      ) : d.hours_raw ? (
        <Card>
          <SectionTitle>Opening hours</SectionTitle>
          <Body muted>{d.hours_raw}</Body>
        </Card>
      ) : null}

      <Card>
        <SectionTitle hint="Your answer helps others plan. Prices from 3+ people replace the estimate.">
          Been here? What did you spend per person?
        </SectionTitle>
        {d.my_price_report !== null ? <Body muted>You said {peso(d.my_price_report)}. You can update it.</Body> : null}
        <Field
          label="Amount per person (₱)"
          value={amount}
          onChangeText={(v) => setAmount(v.replace(/\D/g, '').slice(0, 5))}
          keyboardType="number-pad"
          placeholder="e.g. 450"
        />
        <ErrorText>{report.error instanceof ApiError ? report.error.message : undefined}</ErrorText>
        <Button
          title={report.isSuccess ? 'Thanks! Saved' : 'Share what I paid'}
          variant="secondary"
          disabled={!amount}
          loading={report.isPending}
          onPress={() => report.mutate(Number(amount), { onSuccess: () => setAmount('') })}
        />
      </Card>

      <View style={{ gap: Spacing.two }}>
        <Button title="Get directions" variant="secondary" onPress={() => directions && Linking.openURL(directions)} />
        {d.phone ? <Button title={`Call ${d.phone}`} variant="link" onPress={() => Linking.openURL(`tel:${d.phone}`)} /> : null}
        {d.website ? <Button title="Website" variant="link" onPress={() => Linking.openURL(d.website!)} /> : null}
        <Text style={{ color: c.textSecondary, fontSize: 12, textAlign: 'center' }}>
          Place data © OpenStreetMap contributors.{' '}
          <Text style={{ color: c.primary }} onPress={() => Linking.openURL(d.osm_url)}>
            Fix something on the map
          </Text>
        </Text>
      </View>
    </Screen>
  );
}

/** "Ben", "Ben and Cara", "Ben, Cara and Dan". */
function names(list: string[]) {
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : (list[0] ?? '');
}

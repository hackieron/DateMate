import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { GlassFill, GlassNest } from '@/components/glass';
import { Button, Chip, ChipRow, ErrorText, Field } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import { formatPrice, peso, useReportPrice, type PlaceDetails } from '@/lib/places';

const SETTING = { indoor: 'Indoor', outdoor: 'Outdoor', both: 'Indoor and outdoor' } as const;
const SOURCE = {
  reports: 'Based on what people paid',
  osm: 'From the map listing',
  brand: 'Typical for this chain',
  category: 'Typical for this kind of place',
} as Record<string, string>;

/** Everything known about a place, as lines of one card. Cost and hours open for more. */
export function PlaceInfo({ details: d }: { details: PlaceDetails }) {
  const c = useTheme();
  const p = d.place;
  const price = formatPrice(p.price);
  const hasHours = !!(d.hours || d.hours_raw);

  return (
    <View style={{ overflow: 'hidden', borderRadius: Radius.lg, borderWidth: 1, borderColor: c.glassEdge, paddingHorizontal: Spacing.three }}>
      <GlassFill />
      <GlassNest>
        <Line
          first
          icon={{ ios: 'banknote', android: 'payments', web: 'payments' }}
          title={price ?? 'Cost unknown'}
          detail={[p.price ? SOURCE[p.price.source] : null, SETTING[p.setting]].filter(Boolean).join(' · ')}
          action={d.my_price_report !== null ? `You paid ${peso(d.my_price_report)}` : 'Add what you paid'}>
          <PriceReport details={d} />
        </Line>

        <Line
          icon={{ ios: 'clock', android: 'schedule', web: 'schedule' }}
          title="Opening hours"
          detail={p.today_hours ? `Today ${p.today_hours}` : hasHours ? 'See the listed hours' : 'Not listed on the map'}>
          {d.hours
            ? d.hours.map((h) => (
                <View key={h.day} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.three }}>
                  <Text style={{ color: c.text, fontSize: 14, fontWeight: '600' }}>{h.day}</Text>
                  <Text style={{ flexShrink: 1, color: c.textSecondary, fontSize: 14, textAlign: 'right' }}>{h.hours}</Text>
                </View>
              ))
            : d.hours_raw
              ? <Text style={{ color: c.textSecondary, fontSize: 14 }}>{d.hours_raw}</Text>
              : null}
        </Line>

        {d.good_for.length ? (
          <View style={[styles.line, styles.divided, { borderTopColor: c.border, gap: Spacing.two }]}>
            <Text style={{ color: c.text, fontSize: 15, fontWeight: '700' }}>Good for</Text>
            <ChipRow>
              {d.good_for.map((i) => (
                <Chip key={i.slug} label={`${i.emoji} ${i.name}`} />
              ))}
            </ChipRow>
            {d.facts.length ? <Text style={{ color: c.textSecondary, fontSize: 13 }}>{d.facts.join(' · ')}</Text> : null}
          </View>
        ) : null}

        {d.phone ? (
          <Line
            icon={{ ios: 'phone', android: 'call', web: 'call' }}
            title="Call"
            detail={d.phone}
            onOpen={() => Linking.openURL(`tel:${d.phone}`)}
          />
        ) : null}
        {d.website ? (
          <Line
            icon={{ ios: 'globe', android: 'language', web: 'language' }}
            title="Website"
            detail={d.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
            onOpen={() => Linking.openURL(d.website!)}
          />
        ) : null}
      </GlassNest>
    </View>
  );
}

/**
 * One line of the card. With content it folds open; with `onOpen` it leaves the app;
 * with neither it only shows its text.
 */
function Line({
  icon,
  title,
  detail,
  action,
  first,
  onOpen,
  children,
}: {
  icon: SymbolViewProps['name'];
  title: string;
  detail: string;
  /** Says what opening the line is for. */
  action?: string;
  first?: boolean;
  onOpen?: () => void;
  children?: ReactNode;
}) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  const folds = !!children;
  const pressable = folds || !!onOpen;

  return (
    <View style={!first && [styles.divided, { borderTopColor: c.border }]}>
      <Pressable
        accessibilityRole={onOpen ? 'link' : folds ? 'button' : undefined}
        accessibilityState={folds ? { expanded: open } : undefined}
        aria-expanded={folds ? open : undefined}
        disabled={!pressable}
        onPress={onOpen ?? (() => setOpen(!open))}
        style={({ pressed }) => [styles.line, styles.head, { opacity: pressed ? 0.6 : 1 }]}>
        <View style={[styles.icon, { backgroundColor: c.backgroundSelected }]}>
          <SymbolView name={icon} tintColor={c.primary} size={18} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: c.text, fontSize: 15, fontWeight: '700' }}>{title}</Text>
          <Text numberOfLines={onOpen ? 1 : undefined} style={{ color: c.textSecondary, fontSize: 13 }}>
            {detail}
          </Text>
          {action ? <Text style={{ color: c.primary, fontSize: 13, fontWeight: '700' }}>{action}</Text> : null}
        </View>
        {pressable ? (
          <SymbolView
            name={onOpen
              ? { ios: 'arrow.up.right', android: 'open_in_new', web: 'open_in_new' }
              : open
                ? { ios: 'chevron.up', android: 'keyboard_arrow_up', web: 'keyboard_arrow_up' }
                : { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' }}
            tintColor={c.primary}
            size={onOpen ? 18 : 22}
          />
        ) : null}
      </Pressable>
      {folds ? (
        // Stays mounted, so a typed amount survives folding.
        <View style={{ display: open ? 'flex' : 'none', gap: Spacing.two, paddingBottom: Spacing.three }}>{children}</View>
      ) : null}
    </View>
  );
}

function PriceReport({ details: d }: { details: PlaceDetails }) {
  const c = useTheme();
  const report = useReportPrice(d.place.id);
  const [amount, setAmount] = useState('');

  return (
    <>
      <Text style={{ color: c.textSecondary, fontSize: 13 }}>
        Your answer helps others plan. Prices from 3+ people replace the estimate.
      </Text>
      <Field
        label="What you spent per person (₱)"
        value={amount}
        onChangeText={(v) => {
          report.reset();
          setAmount(v.replace(/\D/g, '').slice(0, 5));
        }}
        keyboardType="number-pad"
        placeholder="e.g. 450"
      />
      <ErrorText>{report.error instanceof ApiError ? report.error.message : undefined}</ErrorText>
      <Button
        small
        title={report.isSuccess ? 'Thanks! Saved' : 'Share what I paid'}
        variant="secondary"
        disabled={!amount}
        loading={report.isPending}
        onPress={() => report.mutate(Number(amount), { onSuccess: () => setAmount('') })}
      />
    </>
  );
}

const styles = StyleSheet.create({
  line: { paddingVertical: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  icon: { width: 36, height: 36, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
});

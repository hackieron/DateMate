import { router } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, Text, View, type AccessibilityRole } from 'react-native';

import { PlacePhoto } from '@/components/place-photo';
import { GlassFill } from '@/components/glass';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { categoryIcon } from '@/lib/category-icons';
import { formatPrice, googleMapsUrl, useToggleFavorite, type PlaceDetails } from '@/lib/places';

/** The card for the pin picked on the map: what the spot is, and what you can do with it. */
export function PlacePreview({ details, onClose }: { details: PlaceDetails; onClose: () => void }) {
  const c = useTheme();
  const { place, saved_by_me: saved } = details;
  const save = useToggleFavorite(place.id);
  const open = () => router.push({ pathname: '/place/[id]', params: { id: String(place.id) } });

  const price = formatPrice(place.price);
  const status =
    place.open_now === null
      ? 'Hours unknown'
      : [place.open_now ? 'Open now' : 'Closed now', place.today_hours ? `Today ${place.today_hours}` : null]
          .filter(Boolean)
          .join(' · ');
  const statusColor = place.open_now === null ? c.textSecondary : place.open_now ? c.success : c.danger;

  const line = (icon: SymbolViewProps['name'], text: string, color: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.one }}>
      <SymbolView name={icon} tintColor={color} size={16} />
      <Text numberOfLines={1} style={{ flex: 1, color, fontSize: 13 }}>
        {text}
      </Text>
    </View>
  );

  return (
    <View
      style={{
        marginHorizontal: 12, marginBottom: 12, padding: 12, gap: 12,
        borderRadius: 18, borderWidth: 1, borderColor: c.glassEdge, overflow: 'hidden',
      }}>
      <GlassFill live />
      <View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${place.name}`}
          onPress={open}
          style={({ pressed }) => ({ flexDirection: 'row', gap: 12, opacity: pressed ? 0.7 : 1 })}>
          <PlacePhoto
            category={place.category.key}
            url={place.photo?.url}
            label={place.name}
            iconSize={36}
            style={{ width: 88, height: 88, borderRadius: Radius.md }}
          />
          <View style={{ flex: 1, justifyContent: 'center', gap: Spacing.one }}>
            {/* The right padding keeps the name clear of the close button. */}
            <Text numberOfLines={2} style={{ color: c.text, fontWeight: '800', fontSize: 17, paddingRight: 40 }}>
              {place.name}
            </Text>
            {line(categoryIcon(place.category.key), [place.cuisine ?? place.category.label, price].filter(Boolean).join(' · '), c.textSecondary)}
            {line({ ios: 'clock', android: 'schedule', web: 'schedule' }, status, statusColor)}
          </View>
        </Pressable>
        {/* Beside the press target, not inside it: a button can't contain another button on web. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close preview"
          onPress={onClose}
          style={({ pressed }) => ({
            position: 'absolute', top: -8, right: -8, width: 44, height: 44,
            alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1,
          })}>
          <SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} tintColor={c.textSecondary} size={20} />
        </Pressable>
      </View>

      {place.photo?.credit ? (
        // Too long to lay over the small picture, but it has to stay visible.
        <Text numberOfLines={2} style={{ color: c.textSecondary, fontSize: 10 }}>
          © {place.photo.credit}
        </Text>
      ) : null}

      <View style={{ flexDirection: 'row', gap: Spacing.two }}>
        <ActionButton primary label="View details" onPress={open} />
        <ActionButton
          role="link"
          label="Photos"
          accessibilityLabel="See photos on Google Maps"
          icon={<SymbolView name={{ ios: 'arrow.up.right.square', android: 'open_in_new', web: 'open_in_new' }} tintColor={c.primary} size={18} />}
          onPress={() => Linking.openURL(googleMapsUrl(place))}
        />
        <ActionButton
          label={saved ? 'Saved' : 'Save'}
          accessibilityLabel={saved ? `Remove ${place.name} from saved` : `Save ${place.name}`}
          selected={saved}
          disabled={save.isPending}
          icon={
            save.isPending ? (
              <ActivityIndicator size="small" color={c.primary} />
            ) : (
              <Text style={{ color: c.primary, fontSize: 18, lineHeight: 20 }}>{saved ? '♥' : '♡'}</Text>
            )
          }
          onPress={() => save.mutate(!saved)}
        />
      </View>
    </View>
  );
}

/** One button in the card's action line. The primary one takes the spare width. */
function ActionButton({
  label,
  accessibilityLabel,
  role = 'button',
  icon,
  primary,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  role?: AccessibilityRole;
  icon?: ReactNode;
  primary?: boolean;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexGrow: primary ? 1 : 0, minHeight: 48, paddingHorizontal: 12,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
        borderRadius: Radius.md, borderWidth: 1, borderColor: primary || selected ? c.primary : c.border,
        backgroundColor: primary ? c.primary : selected ? c.backgroundSelected : c.backgroundElement,
        opacity: pressed ? 0.75 : 1,
      })}>
      {icon}
      <Text style={{ color: primary ? c.primaryText : c.text, fontWeight: '700', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

import type { SymbolViewProps } from 'expo-symbols';

type AndroidName = Extract<NonNullable<Exclude<SymbolViewProps['name'], string>['android']>, string>;

/** Material Symbols name per place category. The map pins (assets/pins) are drawn with the same icons. */
const ICONS: Record<string, AndroidName> = {
  default: 'location_on', milk_tea: 'local_drink', cafe: 'local_cafe', dessert: 'icecream', restaurant: 'restaurant',
  fast_food: 'lunch_dining', bar: 'local_bar', cinema: 'movie', theater: 'theater_comedy', museum: 'museum',
  gallery: 'palette', heritage: 'church', theme_park: 'attractions', park: 'park', viewpoint: 'wb_twilight',
  beach: 'beach_access', nature: 'forest', mall: 'shopping_bag', thrift: 'checkroom', bookstore: 'menu_book',
  arcade: 'sports_esports', bowling: 'sports_baseball', karaoke: 'mic', escape_room: 'key', sports: 'sports_tennis',
  spa: 'spa', hotel: 'hotel', photo: 'photo_camera',
};

/** For SymbolView. iOS falls back to a generic pin symbol. */
export function categoryIcon(category: string): SymbolViewProps['name'] {
  const name = ICONS[category] ?? ICONS.default;
  return { ios: 'mappin', android: name, web: name };
}

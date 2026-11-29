<?php

namespace Database\Seeders;

use App\Models\Interest;
use Illuminate\Database\Seeder;

/**
 * Interest taxonomy, tuned for dating in the Philippines. Safe to re-run (upserts by slug).
 */
class InterestSeeder extends Seeder
{
    public const INTERESTS = [
        'Food & drinks' => [
            ['coffee', 'Coffee & cafés', '☕'],
            ['milk-tea', 'Milk tea', '🧋'],
            ['desserts', 'Desserts', '🍰'],
            ['street-food', 'Street food', '🍢'],
            ['filipino-food', 'Filipino food', '🍲'],
            ['samgyup', 'Samgyup & K-food', '🥓'],
            ['japanese-food', 'Japanese food', '🍣'],
            ['buffet', 'Buffets', '🍽️'],
            ['fine-dining', 'Fine dining', '🥂'],
            ['bars', 'Bars & cocktails', '🍸'],
        ],
        'Arts & culture' => [
            ['movies', 'Movies', '🎬'],
            ['museums', 'Museums', '🏛️'],
            ['art-galleries', 'Art galleries', '🖼️'],
            ['live-music', 'Live music', '🎸'],
            ['theater', 'Theater & shows', '🎭'],
            ['bookstores', 'Bookstores', '📚'],
            ['history', 'Heritage sites', '⛪'],
        ],
        'Outdoors' => [
            ['parks', 'Parks & picnics', '🧺'],
            ['sunsets', 'Sunsets & views', '🌅'],
            ['beach', 'Beach', '🏖️'],
            ['hiking', 'Hiking', '🥾'],
            ['biking', 'Biking', '🚲'],
            ['nature-trips', 'Nature trips', '🌿'],
        ],
        'Activities' => [
            ['arcades', 'Arcades', '🕹️'],
            ['bowling', 'Bowling & billiards', '🎳'],
            ['karaoke', 'Karaoke', '🎤'],
            ['board-games', 'Board game cafés', '🎲'],
            ['escape-rooms', 'Escape rooms', '🔐'],
            ['gaming', 'Video games', '🎮'],
            ['sports', 'Sports', '🏸'],
            ['fitness', 'Fitness', '💪'],
            ['workshops', 'Workshops & crafts', '🎨'],
            ['theme-parks', 'Theme parks', '🎢'],
        ],
        'Shopping & chill' => [
            ['malls', 'Mall dates', '🛍️'],
            ['thrifting', 'Ukay-ukay & thrifting', '👕'],
            ['spa', 'Spa & massage', '💆'],
            ['staycation', 'Staycations', '🏨'],
            ['photo-booths', 'Photo booths', '📸'],
        ],
    ];

    public function run(): void
    {
        $sort = 0;
        foreach (self::INTERESTS as $category => $items) {
            foreach ($items as [$slug, $name, $emoji]) {
                Interest::updateOrCreate(['slug' => $slug], [
                    'name' => $name,
                    'category' => $category,
                    'emoji' => $emoji,
                    'sort' => $sort++,
                ]);
            }
        }
    }
}

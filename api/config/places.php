<?php

/*
 * Date-spot taxonomy. Each category says:
 *  - which OpenStreetMap tags put a place in it ("match": tag => list of values, '*' = any value).
 *    Categories are checked top to bottom; the first match wins, so specific ones come first.
 *  - its default indoor/outdoor setting
 *  - which interests (database/seeders/InterestSeeder) it serves
 *  - a starting price range in PHP (per person, per entry or per group), used until better data exists.
 */
return [
    'timezone' => 'Asia/Manila',

    'categories' => [
        'milk_tea' => [
            'label' => 'Milk tea', 'emoji' => '🧋', 'setting' => 'indoor',
            'match' => ['cuisine' => ['bubble_tea', 'milk_tea', 'tea']],
            'needs' => ['amenity' => ['cafe', 'fast_food']],
            'interests' => ['milk-tea'],
            'price' => [100, 220, 'person'],
        ],
        'cafe' => [
            'label' => 'Café', 'emoji' => '☕', 'setting' => 'indoor',
            'match' => ['amenity' => ['cafe']],
            'interests' => ['coffee'],
            'price' => [180, 400, 'person'],
        ],
        'dessert' => [
            'label' => 'Desserts', 'emoji' => '🍰', 'setting' => 'indoor',
            'match' => ['amenity' => ['ice_cream'], 'shop' => ['pastry', 'confectionery', 'chocolate']],
            'interests' => ['desserts'],
            'price' => [120, 300, 'person'],
        ],
        'restaurant' => [
            'label' => 'Restaurant', 'emoji' => '🍽️', 'setting' => 'indoor',
            'match' => ['amenity' => ['restaurant']],
            'interests' => ['filipino-food', 'samgyup', 'japanese-food', 'buffet', 'fine-dining'],
            'price' => [300, 800, 'person'],
        ],
        'fast_food' => [
            'label' => 'Quick bites', 'emoji' => '🍔', 'setting' => 'indoor',
            'match' => ['amenity' => ['fast_food', 'food_court']],
            'interests' => ['street-food', 'filipino-food'],
            'price' => [120, 300, 'person'],
        ],
        'bar' => [
            'label' => 'Bar', 'emoji' => '🍸', 'setting' => 'indoor',
            'match' => ['amenity' => ['bar', 'pub', 'biergarten', 'nightclub']],
            'interests' => ['bars', 'live-music'],
            'price' => [400, 1000, 'person'],
        ],
        'cinema' => [
            'label' => 'Cinema', 'emoji' => '🎬', 'setting' => 'indoor',
            'match' => ['amenity' => ['cinema']],
            'interests' => ['movies'],
            'price' => [350, 600, 'entry'],
        ],
        'theater' => [
            'label' => 'Theater & arts', 'emoji' => '🎭', 'setting' => 'indoor',
            'match' => ['amenity' => ['theatre', 'arts_centre', 'music_venue', 'concert_hall']],
            'interests' => ['theater', 'live-music', 'workshops'],
            'price' => [300, 2000, 'entry'],
        ],
        'museum' => [
            'label' => 'Museum', 'emoji' => '🏛️', 'setting' => 'indoor',
            'match' => ['tourism' => ['museum']],
            'interests' => ['museums', 'history'],
            'price' => [0, 350, 'entry'],
        ],
        'gallery' => [
            'label' => 'Art gallery', 'emoji' => '🖼️', 'setting' => 'indoor',
            'match' => ['tourism' => ['gallery'], 'shop' => ['art']],
            'interests' => ['art-galleries'],
            'price' => [0, 200, 'entry'],
        ],
        'heritage' => [
            'label' => 'Heritage site', 'emoji' => '⛪', 'setting' => 'outdoor',
            'match' => ['historic' => ['monument', 'castle', 'fort', 'ruins', 'church', 'building', 'heritage', 'city_gate']],
            'interests' => ['history'],
            'price' => [0, 100, 'entry'],
        ],
        'theme_park' => [
            'label' => 'Theme park & zoo', 'emoji' => '🎢', 'setting' => 'outdoor',
            'match' => ['tourism' => ['theme_park', 'zoo', 'aquarium'], 'leisure' => ['water_park']],
            'interests' => ['theme-parks', 'nature-trips'],
            'price' => [600, 2500, 'entry'],
        ],
        'park' => [
            'label' => 'Park', 'emoji' => '🌳', 'setting' => 'outdoor',
            'match' => ['leisure' => ['park', 'garden']],
            'interests' => ['parks', 'biking'],
            'price' => [0, 50, 'entry'],
        ],
        'viewpoint' => [
            'label' => 'Viewpoint', 'emoji' => '🌅', 'setting' => 'outdoor',
            'match' => ['tourism' => ['viewpoint']],
            'interests' => ['sunsets', 'hiking'],
            'price' => [0, 100, 'entry'],
        ],
        'beach' => [
            'label' => 'Beach', 'emoji' => '🏖️', 'setting' => 'outdoor',
            'match' => ['natural' => ['beach'], 'leisure' => ['beach_resort']],
            'interests' => ['beach', 'sunsets'],
            'price' => [0, 300, 'entry'],
        ],
        'nature' => [
            'label' => 'Nature spot', 'emoji' => '🌿', 'setting' => 'outdoor',
            'match' => ['leisure' => ['nature_reserve'], 'natural' => ['waterfall', 'peak', 'hot_spring']],
            'interests' => ['nature-trips', 'hiking'],
            'price' => [0, 300, 'entry'],
        ],
        'mall' => [
            'label' => 'Mall', 'emoji' => '🛍️', 'setting' => 'indoor',
            'match' => ['shop' => ['mall', 'department_store']],
            'interests' => ['malls'],
            'price' => [0, 0, 'entry'],
        ],
        'thrift' => [
            'label' => 'Ukay-ukay & thrift', 'emoji' => '👕', 'setting' => 'indoor',
            'match' => ['shop' => ['second_hand', 'charity']],
            'interests' => ['thrifting'],
            'price' => [200, 800, 'person'],
        ],
        'bookstore' => [
            'label' => 'Bookstore', 'emoji' => '📚', 'setting' => 'indoor',
            'match' => ['shop' => ['books']],
            'interests' => ['bookstores'],
            'price' => [200, 800, 'person'],
        ],
        'arcade' => [
            'label' => 'Arcade & games', 'emoji' => '🕹️', 'setting' => 'indoor',
            'match' => ['leisure' => ['amusement_arcade'], 'shop' => ['games', 'video_games']],
            'interests' => ['arcades', 'gaming', 'board-games'],
            'price' => [300, 800, 'person'],
        ],
        'bowling' => [
            'label' => 'Bowling & billiards', 'emoji' => '🎳', 'setting' => 'indoor',
            'match' => ['leisure' => ['bowling_alley'], 'sport' => ['billiards', '10pin', 'bowls']],
            'interests' => ['bowling'],
            'price' => [250, 600, 'person'],
        ],
        'karaoke' => [
            'label' => 'Karaoke', 'emoji' => '🎤', 'setting' => 'indoor',
            'match' => ['amenity' => ['karaoke_box'], 'leisure' => ['karaoke']],
            'interests' => ['karaoke'],
            'price' => [300, 800, 'person'],
        ],
        'escape_room' => [
            'label' => 'Escape room', 'emoji' => '🔐', 'setting' => 'indoor',
            'match' => ['leisure' => ['escape_game']],
            'interests' => ['escape-rooms'],
            'price' => [600, 1200, 'person'],
        ],
        'sports' => [
            'label' => 'Sports & active', 'emoji' => '🏸', 'setting' => 'both',
            'match' => ['leisure' => ['sports_centre', 'ice_rink', 'trampoline_park', 'climbing', 'fitness_centre']],
            'interests' => ['sports', 'fitness'],
            'price' => [200, 700, 'person'],
        ],
        'spa' => [
            'label' => 'Spa & massage', 'emoji' => '💆', 'setting' => 'indoor',
            'match' => ['shop' => ['massage'], 'leisure' => ['spa', 'sauna'], 'amenity' => ['spa']],
            'interests' => ['spa'],
            'price' => [500, 2000, 'person'],
        ],
        'hotel' => [
            'label' => 'Staycation', 'emoji' => '🏨', 'setting' => 'indoor',
            'match' => ['tourism' => ['hotel', 'resort']],
            'interests' => ['staycation'],
            'price' => [2500, 6000, 'group'],
        ],
        'photo' => [
            'label' => 'Photo studio', 'emoji' => '📸', 'setting' => 'indoor',
            'match' => ['shop' => ['photo', 'photo_studio']],
            'interests' => ['photo-booths'],
            'price' => [150, 500, 'group'],
        ],
    ],

    // Restaurant sub-types from the OSM "cuisine" tag that map to specific interests.
    'cuisine_interests' => [
        'filipino' => 'filipino-food',
        'korean' => 'samgyup',
        'barbecue' => 'samgyup',
        'japanese' => 'japanese-food',
        'sushi' => 'japanese-food',
        'ramen' => 'japanese-food',
        'buffet' => 'buffet',
    ],

    // Well-known PH brands: [regex on name or brand tag, min, max, per].
    'brands' => [
        ['/jollibee/i', 150, 300, 'person'],
        ['/mcdonald/i', 150, 300, 'person'],
        ['/mang inasal/i', 150, 300, 'person'],
        ['/chowking/i', 150, 300, 'person'],
        ['/greenwich/i', 150, 350, 'person'],
        ['/\bkfc\b/i', 180, 350, 'person'],
        ['/max.?s restaurant/i', 400, 700, 'person'],
        ['/vikings/i', 1200, 1900, 'person'],
        ['/yakimix/i', 900, 1300, 'person'],
        ['/samgyupsalamat/i', 500, 700, 'person'],
        ['/starbucks/i', 200, 400, 'person'],
        ['/tim hortons/i', 150, 350, 'person'],
        ['/bo.?s coffee/i', 150, 300, 'person'],
        ['/dunkin/i', 80, 200, 'person'],
        ['/krispy kreme/i', 100, 250, 'person'],
        ['/coco\b/i', 120, 200, 'person'],
        ['/chatime/i', 120, 200, 'person'],
        ['/gong ?cha/i', 130, 220, 'person'],
        ['/timezone/i', 300, 800, 'person'],
        ['/tom.?s world/i', 200, 600, 'person'],
        ['/sm cinema|ayala cinema|robinsons movieworld/i', 350, 600, 'entry'],
    ],

    // User price reports needed before they replace the estimate.
    'min_reports' => 3,

    // Typical minutes a couple spends at each kind of place (default stop length in plans).
    'durations' => [
        'cafe' => 60, 'milk_tea' => 30, 'dessert' => 45, 'restaurant' => 90, 'fast_food' => 45,
        'bar' => 120, 'cinema' => 150, 'theater' => 150, 'museum' => 90, 'gallery' => 60,
        'heritage' => 45, 'theme_park' => 240, 'park' => 60, 'viewpoint' => 45, 'beach' => 180,
        'nature' => 180, 'mall' => 120, 'thrift' => 60, 'bookstore' => 45, 'arcade' => 90,
        'bowling' => 90, 'karaoke' => 120, 'escape_room' => 75, 'sports' => 90, 'spa' => 90,
        'hotel' => 720, 'photo' => 30,
    ],
    'default_duration' => 60,

    // Categories that count as a meal when checking a plan.
    'meal_categories' => ['restaurant', 'fast_food', 'bar'],
];

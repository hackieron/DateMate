<?php

namespace Tests\Feature\Places;

use App\Models\Place;
use App\Models\User;
use App\Services\Couples\CoupleService;
use App\Services\Places\OsmImporter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Sleep;
use Tests\TestCase;

class PlacePhotoTest extends TestCase
{
    use RefreshDatabase;

    private int $osmId = 500;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function place(array $tags = []): Place
    {
        return Place::create([
            'osm_type' => 'n', 'osm_id' => $this->osmId++, 'name' => 'Spot', 'category' => 'cafe',
            'location' => Place::point(14.55, 121.05), 'setting' => 'indoor', 'tags' => $tags,
        ]);
    }

    /** @return array{User, User} */
    private function couple(): array
    {
        [$ana, $ben] = User::factory()->count(2)->create();
        $couples = app(CoupleService::class);
        $couples->accept($ben, $couples->createInvite($ana)->code);

        return [$ana, $ben];
    }

    private function png(int $width = 20, int $height = 20): string
    {
        ob_start();
        imagepng(imagecreatetruecolor($width, $height));

        return base64_encode(ob_get_clean());
    }

    private function upload(User $user, Place $place, ?string $image = null)
    {
        return $this->actingAs($user)->postJson("/api/places/{$place->id}/photos", ['image' => $image ?? $this->png()]);
    }

    private function nearby(User $user)
    {
        return $this->actingAs($user)->getJson('/api/places?lat=14.55&lng=121.05');
    }

    public function test_upload_is_resized_and_shown_to_the_couple_only(): void
    {
        [$ana, $ben] = $this->couple();
        $stranger = User::factory()->create();
        $place = $this->place();

        $this->upload($ana, $place, $this->png(2000, 1000))->assertCreated()->assertJsonPath('photos.0.mine', true);

        $file = DB::table('place_photos')->value('file');
        [$width, $height] = getimagesizefromstring(Storage::disk('local')->get("place-photos/$file"));
        $this->assertSame([1280, 640], [$width, $height]);

        $url = $this->nearby($ben->fresh())->json('places.0.photo.url');
        $this->assertStringStartsWith('/api/place-photos/', $url);
        $this->actingAs($ben)->getJson("/api/places/{$place->id}")->assertJsonPath('photos.0.mine', false);
        $this->get($url)->assertOk()->assertHeader('Content-Type', 'image/jpeg');

        $this->assertNull($this->nearby($stranger)->json('places.0.photo'));
        $this->actingAs($stranger)->getJson("/api/places/{$place->id}")->assertJsonCount(0, 'photos');

        app(CoupleService::class)->leave($ben->fresh());
        $this->assertNull($this->nearby($ben->fresh())->json('places.0.photo'));
        $this->assertNotNull($this->nearby($ana->fresh())->json('places.0.photo'));
    }

    public function test_links_must_be_signed_unchanged_and_unexpired(): void
    {
        $user = User::factory()->create();
        $place = $this->place();
        $this->upload($user, $place)->assertCreated();
        $url = $this->nearby($user)->json('places.0.photo.url');
        $id = DB::table('place_photos')->value('id');

        $this->get("/api/place-photos/$id/file")->assertForbidden();
        $this->get(str_replace("/$id/", '/'.($id + 1).'/', $url))->assertForbidden();
        $this->get($url)->assertOk();
        Carbon::setTestNow(now()->addDays(3));
        $this->get($url)->assertForbidden();
    }

    public function test_only_the_uploader_can_delete(): void
    {
        [$ana, $ben] = $this->couple();
        $this->upload($ana, $this->place())->assertCreated();
        $photo = DB::table('place_photos')->first();

        $this->actingAs($ben)->deleteJson("/api/place-photos/{$photo->id}")->assertNotFound();
        $this->actingAs($ana)->deleteJson("/api/place-photos/{$photo->id}")->assertOk();
        Storage::disk('local')->assertMissing("place-photos/{$photo->file}");
        $this->assertSame(0, DB::table('place_photos')->count());
    }

    public function test_rejects_non_pictures_and_limits_each_person(): void
    {
        $user = User::factory()->create();
        $place = $this->place();

        $this->upload($user, $place, base64_encode('<?php echo 1;'))->assertJsonValidationErrors('image');
        for ($i = 0; $i < 5; $i++) {
            $this->upload($user, $place)->assertCreated();
        }
        $this->upload($user, $place)->assertJsonValidationErrors('image');
        $this->assertCount(5, Storage::disk('local')->allFiles('place-photos'));
    }

    public function test_pruning_keeps_places_that_have_photos(): void
    {
        $user = User::factory()->create();
        $kept = $this->place();
        $gone = $this->place();
        DB::table('places')->update(['seen_at' => now()->subDay()]);
        DB::table('place_photos')->insert(['place_id' => $kept->id, 'user_id' => $user->id, 'file' => 'x.jpg']);

        app(OsmImporter::class)->import(base_path('tests/Fixtures/places.geojsonseq'));

        $this->assertNotNull(Place::find($kept->id));
        $this->assertNull(Place::find($gone->id));
    }

    public function test_wikimedia_command_keeps_only_reusable_photos_from_allowed_links(): void
    {
        Sleep::fake();
        $tagged = $this->place(['wikimedia_commons' => 'File:Tagged_cafe.jpg']);
        $linked = $this->place(['image' => 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Linked.jpg/320px-Linked.jpg']);
        $entity = $this->place(['wikidata' => 'Q42']);
        $noncommercial = $this->place(['wikimedia_commons' => 'File:Nc.jpg']);
        $anonymous = $this->place(['wikimedia_commons' => 'File:Anon.jpg']);
        $this->place(['image' => 'https://www.facebook.com/photo.jpg', 'brand:wikidata' => 'Q37158', 'wikimedia_commons' => 'Category:Cafes']);

        $page = fn (string $name, string $license, string $artist = '<a href="#">Juan</a>') => [
            'title' => "File:$name",
            'imageinfo' => [[
                'mime' => 'image/jpeg', 'thumburl' => "https://upload.wikimedia.org/thumb/$name",
                'descriptionurl' => "https://commons.wikimedia.org/wiki/File:$name",
                'extmetadata' => ['LicenseShortName' => ['value' => $license], 'Artist' => ['value' => $artist]],
            ]],
        ];
        Http::fake([
            'www.wikidata.org/*' => Http::response(['entities' => ['Q42' => ['claims' => ['P18' => [['mainsnak' => ['datavalue' => ['value' => 'Entity.jpg']]]]]]]]),
            'commons.wikimedia.org/*' => Http::response(['query' => ['pages' => [
                $page('Tagged cafe.jpg', 'CC BY-SA 4.0'), $page('Linked.jpg', 'CC0', ''), $page('Entity.jpg', 'Public domain'),
                $page('Nc.jpg', 'CC BY-NC 2.0'), $page('Anon.jpg', 'CC BY 4.0', ''),
            ]]]),
        ]);

        // Twice: running again must not duplicate anything.
        $this->artisan('places:photos')->assertSuccessful();
        $this->artisan('places:photos')->assertSuccessful();

        $this->assertEqualsCanonicalizing([$tagged->id, $linked->id, $entity->id], DB::table('place_open_photos')->pluck('place_id')->all());
        $this->assertSame('Juan', DB::table('place_open_photos')->where('place_id', $tagged->id)->value('author'));
        $this->assertNull(DB::table('place_open_photos')->where('place_id', $noncommercial->id)->first());
        $this->assertNull(DB::table('place_open_photos')->where('place_id', $anonymous->id)->first());
        Http::assertNotSent(fn ($r) => str_contains(urldecode($r->url()), 'Q37158') || str_contains($r->url(), 'facebook'));

        $this->nearby(User::factory()->create())->assertJsonFragment(['credit' => 'Juan · CC BY-SA 4.0 · Wikimedia Commons']);
    }
}

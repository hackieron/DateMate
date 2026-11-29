<?php

namespace Tests\Feature;

use App\Models\Interest;
use App\Models\User;
use Database\Seeders\InterestSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProfileTest extends TestCase
{
    use RefreshDatabase;

    private array $prefs = [
        'budget_per_date' => 2000,
        'vibe' => 3,
        'setting' => 'any',
        'transport' => 'commute',
        'max_travel_km' => 10,
        'diet' => ['no_pork'],
    ];

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(InterestSeeder::class);
    }

    private function pick(int $n, int $weight = 1): array
    {
        return Interest::orderBy('id')->limit($n)->pluck('id')
            ->map(fn ($id) => ['id' => $id, 'weight' => $weight])->all();
    }

    public function test_interests_are_grouped_by_category(): void
    {
        $this->actingAs(User::factory()->create())->getJson('/api/interests')
            ->assertOk()
            ->assertJsonPath('categories.0.category', 'Food & drinks')
            ->assertJsonStructure(['categories' => [['category', 'interests' => [['id', 'slug', 'name', 'emoji']]]]]);
    }

    public function test_onboarding_needs_interests_and_preferences(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->getJson('/api/auth/me')->assertJsonPath('onboarded', false);

        $this->actingAs($user)->putJson('/api/me/interests', ['interests' => $this->pick(4, 2)])
            ->assertOk()
            ->assertJsonCount(4, 'interests')
            ->assertJsonPath('interests.0.weight', 2)
            ->assertJsonPath('user.onboarded', false);

        $this->actingAs($user)->putJson('/api/me/preferences', $this->prefs)
            ->assertOk()
            ->assertJsonPath('preferences.diet', ['no_pork'])
            ->assertJsonPath('user.onboarded', true);
    }

    public function test_interests_replace_previous_choice(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->putJson('/api/me/interests', ['interests' => $this->pick(5)]);
        $this->actingAs($user)->putJson('/api/me/interests', ['interests' => $this->pick(3)])
            ->assertJsonCount(3, 'interests');
    }

    public function test_too_few_or_invalid_interests_are_rejected(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->putJson('/api/me/interests', ['interests' => $this->pick(2)])
            ->assertUnprocessable()->assertJsonValidationErrors('interests');

        $bad = $this->pick(3);
        $bad[0]['weight'] = 7;
        $bad[1]['id'] = 99999;
        $this->actingAs($user)->putJson('/api/me/interests', ['interests' => $bad])
            ->assertJsonValidationErrors(['interests.0.weight', 'interests.1.id']);
    }

    public function test_invalid_preferences_are_rejected(): void
    {
        $this->actingAs(User::factory()->create())->putJson('/api/me/preferences', [
            ...$this->prefs, 'setting' => 'underwater', 'vibe' => 9, 'diet' => ['carnivore'],
        ])->assertJsonValidationErrors(['setting', 'vibe', 'diet.0']);
    }

    public function test_preferences_update_in_place(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->putJson('/api/me/preferences', $this->prefs);
        $this->actingAs($user)->putJson('/api/me/preferences', [...$this->prefs, 'budget_per_date' => 5000, 'diet' => []])
            ->assertJsonPath('preferences.budget_per_date', 5000)
            ->assertJsonPath('preferences.diet', []);

        $this->assertSame(1, $user->preferences()->count());
    }
}

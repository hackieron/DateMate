<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class AccountTest extends TestCase
{
    use RefreshDatabase;

    private function png(int $width = 800, int $height = 600): string
    {
        $image = imagecreatetruecolor($width, $height);
        ob_start();
        imagepng($image);

        return base64_encode(ob_get_clean());
    }

    public function test_name_can_be_changed_but_not_email(): void
    {
        $user = User::factory()->create(['email' => 'me@example.test']);

        $this->actingAs($user)->patchJson('/api/me', ['name' => 'New Name', 'email' => 'other@example.test'])
            ->assertOk()->assertJsonPath('name', 'New Name')->assertJsonPath('email', 'me@example.test');
    }

    public function test_changing_password_needs_the_current_one_and_signs_out_other_devices(): void
    {
        $user = User::factory()->create(['password' => 'old-password']);
        $mine = $user->createToken('this')->plainTextToken;
        $user->createToken('other');
        $body = ['password' => 'new-password', 'password_confirmation' => 'new-password'];

        $this->withToken($mine)->putJson('/api/me/password', [...$body, 'current_password' => 'wrong'])
            ->assertUnprocessable()->assertJsonValidationErrors('current_password');
        $this->withToken($mine)->putJson('/api/me/password', $body)->assertJsonValidationErrors('current_password');
        $this->withToken($mine)->putJson('/api/me/password', [...$body, 'current_password' => 'old-password'])->assertOk();

        $this->assertTrue(Hash::check('new-password', $user->fresh()->password));
        $this->assertSame(['this'], $user->tokens()->pluck('name')->all());
    }

    public function test_social_account_can_set_a_first_password(): void
    {
        $user = User::factory()->create(['password' => null]);

        $this->withToken($user->createToken('this')->plainTextToken)
            ->putJson('/api/me/password', ['password' => 'new-password', 'password_confirmation' => 'new-password'])
            ->assertOk()->assertJsonPath('user.has_password', true);
    }

    public function test_avatar_is_cropped_served_replaced_and_removed(): void
    {
        Storage::fake('local');
        $user = User::factory()->create();

        $first = $this->actingAs($user)->putJson('/api/me/avatar', ['image' => $this->png()])->assertOk()->json('avatar_url');
        $this->assertStringStartsWith('/api/avatars/', $first);
        $this->get($first)->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        [$width, $height] = getimagesizefromstring(Storage::disk('local')->get('avatars/'.basename($first)));
        $this->assertSame([512, 512], [$width, $height]);

        $second = $this->putJson('/api/me/avatar', ['image' => 'data:image/png;base64,'.$this->png(40, 90)])->json('avatar_url');
        Storage::disk('local')->assertMissing('avatars/'.basename($first));

        $this->deleteJson('/api/me/avatar')->assertOk()->assertJsonPath('avatar_url', null);
        Storage::disk('local')->assertMissing('avatars/'.basename($second));
    }

    public function test_avatar_rejects_files_that_are_not_pictures(): void
    {
        Storage::fake('local');

        $this->actingAs(User::factory()->create())
            ->putJson('/api/me/avatar', ['image' => base64_encode('<?php echo 1;')])
            ->assertUnprocessable()->assertJsonValidationErrors('image');
        $this->assertSame([], Storage::disk('local')->allFiles('avatars'));
    }

    public function test_account_changes_need_a_signed_in_user(): void
    {
        $this->patchJson('/api/me', ['name' => 'x'])->assertUnauthorized();
        $this->putJson('/api/me/avatar', ['image' => 'x'])->assertUnauthorized();
    }
}

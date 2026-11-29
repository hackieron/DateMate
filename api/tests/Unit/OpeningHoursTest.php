<?php

namespace Tests\Unit;

use App\Services\Places\OpeningHours;
use Illuminate\Support\Carbon;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class OpeningHoursTest extends TestCase
{
    // 2026-11-30 is a Monday.
    private function at(string $dayTime): Carbon
    {
        return Carbon::parse("2026-11-30 $dayTime", 'Asia/Manila');
    }

    public static function openCases(): array
    {
        return [
            '24/7' => ['24/7', '+0 day 03:00', true],
            'simple daily open' => ['10:00-22:00', '+0 day 12:00', true],
            'simple daily before opening' => ['10:00-22:00', '+0 day 09:59', false],
            'closing minute is closed' => ['10:00-22:00', '+0 day 22:00', false],
            'weekday range' => ['Mo-Fr 08:00-17:00', '+0 day 09:00', true],
            'weekend off' => ['Mo-Fr 08:00-17:00; Sa,Su off', '+5 day 09:00', false],
            'saturday rule' => ['Mo-Fr 08:00-17:00; Sa 09:00-12:00', '+5 day 10:00', true],
            'split hours' => ['Mo-Su 11:00-14:00,17:00-22:00', '+0 day 15:00', false],
            'split hours evening' => ['Mo-Su 11:00-14:00,17:00-22:00', '+0 day 18:00', true],
            'past midnight same night' => ['Fr,Sa 18:00-02:00', '+4 day 23:30', true],
            'past midnight next morning' => ['Fr,Sa 18:00-02:00', '+5 day 01:00', true],
            'past midnight after close' => ['Fr,Sa 18:00-02:00', '+5 day 02:30', false],
            'wrap-around day range' => ['Sa-Mo 10:00-18:00', '+0 day 11:00', true],
            'later rule overrides' => ['Mo-Su 10:00-22:00; Mo off', '+0 day 12:00', false],
            'public holiday rule ignored' => ['Mo-Su 10:00-20:00; PH off', '+0 day 12:00', true],
        ];
    }

    #[DataProvider('openCases')]
    public function test_is_open_at(string $raw, string $when, bool $expected): void
    {
        [$offset, $time] = explode(' day ', $when);
        $at = $this->at($time)->addDays((int) $offset);

        $this->assertSame($expected, OpeningHours::isOpenAt(OpeningHours::parse($raw), $at), "$raw at {$at->format('D H:i')}");
    }

    public function test_unparseable_hours_are_unknown(): void
    {
        foreach (['sunrise-sunset', 'Jan-Mar Mo 10:00-12:00', 'by appointment', 'Mo 25:00-26:00', ''] as $raw) {
            $this->assertNull(OpeningHours::parse($raw), $raw);
        }
        $this->assertNull(OpeningHours::isOpenAt(null, $this->at('10:00')));
    }

    public function test_describe_day(): void
    {
        $week = OpeningHours::parse('Mo-Fr 10:00-22:00; Su off');

        $this->assertSame('10:00 AM – 10:00 PM', OpeningHours::describeDay($week, 'mo'));
        $this->assertSame('Closed', OpeningHours::describeDay($week, 'su'));
        $this->assertSame('Open 24 hours', OpeningHours::describeDay(OpeningHours::parse('24/7'), 'we'));
        $this->assertSame('7:00 AM – Midnight', OpeningHours::describeDay(OpeningHours::parse('Mo 07:00-24:00'), 'mo'));
        $this->assertSame('6:00 PM – 2:00 AM', OpeningHours::describeDay(OpeningHours::parse('Mo 18:00-02:00'), 'mo'));
    }
}

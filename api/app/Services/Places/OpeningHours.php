<?php

namespace App\Services\Places;

use Carbon\CarbonInterface;

/**
 * Parses the common subset of OSM "opening_hours" strings, e.g.
 *   "24/7", "Mo-Su 10:00-22:00", "Mo-Fr 08:00-17:00; Sa 09:00-12:00; Su off",
 *   "10:00-21:00", "Mo-Th 11:00-23:00; Fr,Sa 11:00-02:00".
 * Anything fancier (holidays, months, sunrise…) returns null = "hours unknown".
 *
 * Parsed form: ['mo' => [[600, 1320]], 'tu' => [...], ...] in minutes after midnight.
 * A range may end after 1440 when it runs past midnight.
 */
class OpeningHours
{
    public const DAYS = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];

    /** @return array<string, list<array{int,int}>>|null */
    public static function parse(?string $raw): ?array
    {
        $raw = trim((string) $raw);
        if ($raw === '') {
            return null;
        }

        if (strcasecmp($raw, '24/7') === 0) {
            return array_fill_keys(self::DAYS, [[0, 1440]]);
        }

        $week = array_fill_keys(self::DAYS, []);

        foreach (preg_split('/\s*;\s*/', $raw, -1, PREG_SPLIT_NO_EMPTY) as $rule) {
            // Public-holiday-only rules are ignored ("PH off", "PH 10:00-18:00").
            if (preg_match('/^PH\b/i', $rule)) {
                continue;
            }

            if (! preg_match('/^(?:(?<days>[A-Za-z,\-\s]+?)\s+)?(?<times>off|closed|\d.*)$/i', $rule, $m)) {
                return null;
            }

            $days = self::days($m['days'] ?? '');
            if ($days === null) {
                return null;
            }

            if (preg_match('/^(off|closed)$/i', $m['times'])) {
                foreach ($days as $d) {
                    $week[$d] = [];
                }

                continue;
            }

            $ranges = [];
            foreach (preg_split('/\s*,\s*/', $m['times']) as $span) {
                if (! preg_match('/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?$/', $span, $t)) {
                    return null;
                }
                $start = (int) $t[1] * 60 + (int) $t[2];
                $end = (int) $t[3] * 60 + (int) $t[4];
                if ($start > 1440 || $end > 1440 * 2) {
                    return null;
                }
                if ($end <= $start) {
                    $end += 1440; // runs past midnight
                }
                $ranges[] = [$start, $end];
            }

            // Later rules override earlier ones for the same days (OSM semantics).
            foreach ($days as $d) {
                $week[$d] = $ranges;
            }
        }

        return $week;
    }

    /** @return list<string>|null */
    private static function days(string $spec): ?array
    {
        $spec = trim(strtolower($spec));
        if ($spec === '') {
            return self::DAYS;
        }

        $out = [];
        foreach (preg_split('/\s*,\s*/', $spec) as $part) {
            if (preg_match('/^([a-z]{2})\s*-\s*([a-z]{2})$/', $part, $r)) {
                $from = array_search($r[1], self::DAYS, true);
                $to = array_search($r[2], self::DAYS, true);
                if ($from === false || $to === false) {
                    return null;
                }
                for ($i = $from; ; $i = ($i + 1) % 7) {
                    $out[] = self::DAYS[$i];
                    if ($i === $to) {
                        break;
                    }
                }
            } elseif (in_array($part, self::DAYS, true)) {
                $out[] = $part;
            } else {
                return null;
            }
        }

        return array_values(array_unique($out));
    }

    /** True / false, or null when hours are unknown. $at should be in local (Manila) time. */
    public static function isOpenAt(?array $week, CarbonInterface $at): ?bool
    {
        if ($week === null) {
            return null;
        }

        $today = self::DAYS[$at->dayOfWeekIso - 1];
        $yesterday = self::DAYS[($at->dayOfWeekIso + 5) % 7];
        $minute = $at->hour * 60 + $at->minute;

        foreach ($week[$today] ?? [] as [$start, $end]) {
            if ($minute >= $start && $minute < $end) {
                return true;
            }
        }

        // A late-night range from yesterday may still be running.
        foreach ($week[$yesterday] ?? [] as [$start, $end]) {
            if ($end > 1440 && $minute < $end - 1440) {
                return true;
            }
        }

        return false;
    }

    /** Human-readable hours for one day, e.g. "10:00 AM – 10:00 PM" or "Closed". */
    public static function describeDay(?array $week, string $day): ?string
    {
        if ($week === null) {
            return null;
        }
        $ranges = $week[$day] ?? [];
        if ($ranges === []) {
            return 'Closed';
        }
        if ($ranges === [[0, 1440]]) {
            return 'Open 24 hours';
        }

        return implode(', ', array_map(fn ($r) => self::time($r[0]).' – '.self::time($r[1]), $ranges));
    }

    private static function time(int $minutes): string
    {
        if ($minutes === 1440) {
            return 'Midnight';
        }
        $minutes %= 1440;

        return date('g:i A', mktime(intdiv($minutes, 60), $minutes % 60));
    }
}

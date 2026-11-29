# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

DateMate is a couple date planner for the Philippines market (currency ₱). Partners link accounts, set interests, browse date spots on a map, and co-plan dates with AI. The output is a shared, scheduled, mapped itinerary with a checklist. It is a monorepo:

- `api/`: Laravel 12 (PHP 8.3) REST API. Sanctum bearer tokens, Reverb WebSockets, PostgreSQL + PostGIS, Redis (via `predis`, since the `phpredis` extension isn't installed).
- `mobile/`: Expo SDK 58 / React Native 0.88, Expo Router, TypeScript, Zustand, TanStack Query.
- `infra/`: `docker-compose.yml` runs postgis, redis, mailpit and osrm. `osrm` is behind the `routing` profile and needs `infra/osm/prepare-osrm.sh` run once first.

Phases 1 (auth), 2 (partner invites, interests, preferences) and 3 (OSM places, Explore map, place details, favorites, price reports) are built. Still to come: shared plans with real-time sync → AI planner → polish. The full approved plan, with the data model and module names, is at `C:\Users\My PC\.claude\plans\hey-so-i-want-vectorized-cookie-of-4373f915-17cf-4f24-9bb4-ae8b891b095c.md`.

**Hard constraint: everything must be free to run.** The user has no budget. Do not add paid APIs or services without asking first:
- Maps: OpenStreetMap data imported into PostGIS, OpenFreeMap tiles, self-hosted OSRM.
- Prices: baselines and user reports, with no paid web lookups.
- AI: Gemini free tier, then Groq free tier, then a rule-based planner, behind a provider-agnostic `LlmProvider`.
- Prompts sent to Gemini's free tier must not contain names, emails or exact home locations.

## Commands

API (run from `api/`):
```
php artisan test                                   # full suite
php artisan test --filter=SocialAuthTest           # one class
php artisan test --filter=test_login_with_correct_and_wrong_password
php artisan serve                                  # http://localhost:8000
php artisan migrate
php artisan db:seed                                # interest taxonomy (idempotent)
php artisan db:seed --class=DevUserSeeder          # verified test users ana@/ben@datemate.test, password "password"
```

Loading places (about 67k across the Philippines):
1. Download `infra/osm/data/philippines-latest.osm.pbf` (about 600 MB, from Geofabrik).
2. Run `php artisan places:extract`. It runs osmium in a throwaway `debian:bookworm-slim` Docker container. Add `--bbox=w,s,e,n` to extract only one area.
3. Run `php artisan places:import`. Use `--keep` for partial files, so places outside that file aren't pruned.

Don't use the public Overpass API. It refuses automated bulk queries.

Use the DevUserSeeder accounts for manual testing. Registering made-up addresses would send real email through Gmail. To test two users in one browser, sign one in at `http://127.0.0.1:8081` and the other at `localhost:8081`; they're separate origins, so their stored tokens don't collide.

Mobile (run from `mobile/`):
```
npx tsc --noEmit && npx expo lint                  # run both before calling mobile work done
npm run web | npm run android | npm run ios
npx expo install <pkg>                             # always use this instead of npm install for deps
```

Local services: `docker compose -f infra/docker-compose.yml up -d`. Mailpit's UI is at http://localhost:8025, and verification emails land there.

Browser preview: `.claude/launch.json` defines `mobile-web`, which runs Expo web on port 8081.

## Environment gotchas (Windows dev machine)

- PHP comes from Laragon, with `pdo_pgsql` enabled. Postgres and Redis run in Docker (`docker compose -f infra/docker-compose.yml up -d postgres redis`).
- `api/.env` sends real email through Gmail SMTP using the user's Gmail app password. Laragon's own Mailpit (ports 1025/8025, which is why the compose `mailpit` service fails to bind) is the alternative; the switch-back values are in a comment in `.env`.
- Sending the verification code catches and logs mail failures, so sign-up still succeeds when SMTP is down. Check `storage/logs/laravel.log` if codes don't arrive.
- Tests run against the `datemate_test` Postgres + PostGIS database (created by `infra/postgres/init.sql`), so Docker must be up to run them.
- Windows PHP OpenSSL can't generate keys without a config file. Tests that need RSA keys pass `config => base_path('tests/Fixtures/openssl.cnf')`.
- To run the API without Docker for a quick manual check, override the env inline: `DB_CONNECTION=sqlite DB_DATABASE=<abs path> CACHE_STORE=file QUEUE_CONNECTION=sync MAIL_MAILER=log BROADCAST_CONNECTION=log php artisan serve`. Verification codes then appear in `storage/logs/laravel.log`.
- There's no Python on the machine. Use PHP or Node for scripting.

## Architecture

### API auth (`api/app`)

- **Routes:** everything is under `/api/auth/*` (`routes/api.php`).
- **Rate limiting:** login, register, social sign-in and code verification use the named `auth` rate limiter. It is defined in `AppServiceProvider`: 10 requests per minute, keyed by email + IP.
- **JSON responses:** `JsonResource::withoutWrapping()` is set globally, so resources return flat objects, not `{data: …}`. `bootstrap/app.php` forces JSON exception rendering for `api/*`.
- **Email verification:** uses 6-digit codes, not Laravel's signed links. `Services/Auth/EmailVerificationCodes` stores a hashed code in the cache for 15 minutes and locks after 5 wrong attempts. `User` deliberately does not implement `MustVerifyEmail`.
- **Social sign-in:** the mobile app sends a provider ID token to `POST /api/auth/social/{google|apple}`. `SocialTokenVerifier` checks it against the provider's JWKS (cached for 6 hours), plus the issuer and the audience from `services.{google,apple}.client_ids` (env `GOOGLE_CLIENT_IDS` / `APPLE_CLIENT_IDS`, comma-separated).
  - Accounts are linked by `google_id` / `apple_id`.
  - An existing email account is linked only when the provider says the email is verified. This prevents account takeover.
  - Social-only users have a `null` password.
- **Testing social sign-in:** feature tests mock `SocialTokenVerifier`. `tests/Unit/SocialTokenVerifierTest` signs real RS256 tokens against a faked JWKS.

### API couples and profile

- **Route protection:** routes outside `/api/auth` require `auth:sanctum` plus the `verified.email` middleware alias (`EnsureEmailIsVerified`, returns 403 JSON).
- **One couple per user:** enforced by the unique `couple_members.user_id`. `User::couple()` returns the active couple.
  - Creating an invite starts a one-person couple if the user has none.
  - Accepting an invite deletes the joiner's own one-person couple.
  - Unlinking removes both members and sets `couples.ended_at`; the row is kept for history.
- **Couple logic:** lives in `Services/Couples/CoupleService`.
  - It throws `CoupleException`, which renders its own JSON status (409 = already linked, 422 = bad or expired invite).
  - Only one invite per couple is open at a time.
  - Invites accept either the 6-digit `code` or the 40-character link `token` in the same `invite` field.
  - Invite lookups use the `invites` rate limiter (5/min, 30/hour per user), because 6-digit codes are guessable.
- **Onboarding flags:** `UserResource` exposes `onboarded` (at least 3 interests and a saved preferences row) and `has_partner`. The app's navigation depends on both.
- **Shared interests:** `CoupleResource` computes `shared_interests` (the intersection, sorted by combined weight). Interest weight is 1 = like, 2 = love, and the API allows up to 3.

### API places (`app/Services/Places`, `config/places.php`)

- **Taxonomy:** `config/places.php` is the single source for the place taxonomy. For each category it defines:
  - the OSM tag matchers (first match wins; `needs` adds required tags)
  - the default indoor/outdoor setting
  - the interest slugs the category serves
  - a baseline ₱ price range
  - It also lists PH brand price regexes. `places:extract` builds its osmium filter from this config, so after adding a category, re-run extract and import.
- **Importer:** `OsmImporter` upserts on `(osm_type, osm_id)`.
  - Areas (malls, parks) are stored as `ST_PointOnSurface`.
  - Rows not seen in a full import are pruned.
  - A price whose `price_source = 'reports'` is never overwritten.
- **Prices (`PriceResolver`):** sources in priority order are couple reports (median middle half, 3 or more reports), then OSM `fee`/`charge`, then brand, then category. The client shows a `~` for estimates.
- **Opening hours:** `OpeningHours` parses common OSM `opening_hours` into minutes per day; ranges may run past 1440 for past-midnight hours. Anything it can't parse is `null` and means "unknown". Hours are evaluated in `Asia/Manila`.
  - `open_at` filtering happens in PHP after the SQL query.
  - Places with unknown hours are kept.
- **Locations:** `places.location` is a `geography(Point,4326)`. Read it with `Place::withCoordinates()` and `->near(lat, lng, meters)` (which adds `distance_m`), and write it with `Place::point(lat, lng)`.
- **Endpoints and filters:** `PlaceSearch` holds the filters shared by `GET /places` (nearby list) and `GET /places/map` (GeoJSON in a bbox, max 2000).
  - `match=couple` uses shared interests, or the union of both partners' interests if they share none.
- **Favorites:** stored per user. Couple views combine both partners' favorites.

### Mobile (`mobile/src`)

- **Routing:** `app/_layout.tsx` hydrates auth, then picks a route group with `Stack.Protected` guards. Navigation follows from auth state, so screens don't redirect manually after login or onboarding.
  - Signed out → `(auth)`, whose initial route `welcome` is set via `unstable_settings`.
  - Signed in but unverified → `verify-email`.
  - Verified but not onboarded → `onboarding/`.
  - Onboarded → `(app)`.
  - Onboarding is a real path segment, not a group, so `/onboarding/interests` doesn't collide with `(app)/interests`.
- **Invite links:** `invite/[token]` is unguarded. It either opens `(app)/join` or saves the token with `pendingInvite`, and Home offers it later.
- **Server data:** lives in TanStack Query hooks in `lib/queries.ts`. Mutations push the returned `user` into the auth store so the navigation guards update.
- **Waiting for a partner:** `useCouple` polls every 4 seconds while an invite is open, including in the background.
- **Screen layout:** `(app)/(tabs)` holds the Home and Explore tabs (`expo-router/tabs`). Other `(app)` screens (`place/[id]`, `partner`, …) stack above them. Place queries live in `lib/places.ts`.
- **Map:** `components/places-map.tsx` uses `@maplibre/maplibre-react-native` v11 (`Map`, `Camera`, `GeoJSONSource`, `Layer` with style-spec props). It needs a dev build and has not yet been run on a device. `places-map.web.tsx` uses `maplibre-gl` v6. Both share the layer definitions in `lib/map.ts`.
  - Tiles come from OpenFreeMap (free, no key).
  - On web, maplibre's worker is served from `public/maplibre-gl-worker.mjs`, which the `postinstall` script copies from node_modules (gitignored). If the web map is blank with "Worker failed to load", run `npm install` or `node scripts/copy-maplibre-worker.js`.
- **API client (`lib/api.ts`):** a `fetch` wrapper that adds the bearer token. It throws `ApiError`, which carries Laravel validation errors (`err.field('email')`), and a 401 triggers sign-out.
  - The API base URL is `EXPO_PUBLIC_API_URL` if set.
  - Otherwise it uses the Expo dev host's IP on port 8000, with `10.0.2.2` for the Android emulator and `localhost` as the last fallback.
- **Auth state (`stores/auth.ts`):** a Zustand store that holds auth state and persists the token in `expo-secure-store`, or `localStorage` on web.
- **Shared UI:** `components/ui.tsx` provides `Screen`, `Title`, `Field`, `Button` and similar.
- **Theme:** colors live in `constants/theme.ts` (light/dark); `hooks/use-theme` returns the active palette.
- **Path alias:** `@/*` maps to `src/*`.

### Expo rules (from `mobile/AGENTS.md`)

- Expo SDK 58 is newer than most training data. Check the versioned docs (`https://docs.expo.dev/versions/v58.0.0/`, `https://docs.expo.dev/llms.txt`) before using Expo or React Native APIs.
- `ios/` and `android/` are generated (Continuous Native Generation). Never edit them; configure native behavior through `app.json` and config plugins.
- Libraries with native code need a development build, because Expo Go won't load them. This includes the planned MapLibre map and Google/Apple sign-in. Build with `npx expo run:android` or EAS.
- The app's deep-link scheme is `datemate`, which will be used for invite links (`datemate://invite/{token}`).

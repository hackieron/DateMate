# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

DateMate is a couple date planner for the Philippines market (currency ₱). Partners link accounts, set interests, browse date spots on a map, and co-plan dates with AI. The output is a shared, scheduled, mapped itinerary with a checklist. It is a monorepo:

- `api/`: Laravel 12 (PHP 8.3) REST API. Sanctum bearer tokens, Reverb WebSockets, PostgreSQL + PostGIS, Redis (via `predis`, since the `phpredis` extension isn't installed).
- `mobile/`: Expo SDK 58 / React Native 0.88, Expo Router, TypeScript, Zustand, TanStack Query.
- `infra/`: `docker-compose.yml` runs postgis, redis, mailpit and osrm. `osrm` is behind the `routing` profile and needs `infra/osm/prepare-osrm.sh` run once first.

Phases 1 (auth), 2 (partner invites, interests, preferences), 3 (OSM places, Explore map, place details, favorites, price reports), 4 (shared date plans: schedule, travel times, checks, checklist, live sync) and 5 (AI planner: Gemini → Groq → rule-based, plus per-stop tweaks) are built. Still to come: polish (notifications, history, empty states). The full approved plan, with the data model and module names, is at `C:\Users\My PC\.claude\plans\hey-so-i-want-vectorized-cookie-of-4373f915-17cf-4f24-9bb4-ae8b891b095c.md`.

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

Local services: `docker compose -f infra/docker-compose.yml up -d postgres redis`.
- Routing: `bash infra/osm/prepare-osrm.sh` once (about 3 minutes, 1.2 GB RAM), then `docker compose -f infra/docker-compose.yml --profile routing up -d osrm` serves OSRM on port 5000.
- Live updates: `php artisan reverb:start --host=0.0.0.0 --port=8080`.

PC as a temporary public server: `start-server.ps1` (see `TUNNEL.md`). It runs a Cloudflare quick tunnel to a `tunnel-proxy` Caddy container on port 8888, which joins the API (8000) and Reverb (8080). The app's server address can be changed at runtime (`lib/server.ts`, the `/server` screen, and a "Can't reach the server" state in the root layout), so one APK keeps working when the tunnel address changes. `GET /api/ping` → `{"app":"datemate"}` identifies the server.

Browser preview: `.claude/launch.json` defines `mobile-web` (Expo web, 8081), `api` (8000) and `reverb` (8080). `EXPO_PUBLIC_*` variables are inlined at bundle time, so restart `mobile-web` after editing `mobile/.env.local`.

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

### API plans (`app/Services/Plans`)

- **Visibility:** a `DatePlan` has no couple id. `created_by` plus the creator's current partner can see and edit it (`DatePlan::visibleTo()`, `canBeAccessedBy()`). Unlinking hides plans from the ex-partner, and invite or unlink logic can't cascade-delete plans. Inaccessible plans return 404.
- **Stops:** `plan_stops` store `start_time` and `duration_min`, plus cached `travel_min`/`travel_m` from the previous located stop.
  - `PlanService::addStop()` sets defaults: duration from `config('places.durations')`, cost from the price midpoint per person, and a start time right after the previous stop plus travel, rounded up to 5 minutes.
  - Custom stops (`custom_name`, no place) don't affect travel.
- **Routing (`RoutingService`):** driving uses OSRM free-flow time × 1.4 for PH traffic. Commute is that × 1.3 + 10 minutes, but under 800 m it's walking time. Walking, or OSRM being down (cached as `osrm:down` for 5 minutes), falls back to a distance-based estimate. The route geometry has `source: osrm|estimate`.
- **Checks (`PlanValidator`):** rule-based, no AI. Issue types are `tight`, `gap`, `closed`, `closes_early`, `over_budget` and `no_meal`, and each can carry a `fix` (`set_start`, `auto_schedule`, `add_food`) that the app applies with one tap. The validator runs inside `PlanResource`, so every plan response includes fresh issues.
- **Responses:** every plan mutation endpoint returns the full fresh `PlanResource` and calls `PlanBroadcaster::changed()`.
  - `PlanBroadcaster::changed()` sends `PlanChanged` (`ShouldBroadcastNow`, `.plan.changed` on `private-user.{id}` for both members).
  - Broadcast failures are caught, so edits work when Reverb is down.
- **Channel auth:** `POST /api/broadcasting/auth` with Sanctum, set up via `withBroadcasting` in `bootstrap/app.php`. Channels are `user.{id}` (private) and `plan.{id}` (presence: who's viewing).
- **Completing stops:** marking a stop done with `spent_total` also writes the user's place price report (`spent / 2`) and syncs plan status (`planned → in_progress → done`).

### API AI planner (`app/Ai`, `config/ai.php`)

- **One AI call, chosen from real places:** the AI never searches places itself.
  1. `Planning\CandidateFinder` picks about 25 real places near the area. It scores them by both partners' interest weights (+2 if both like it), vibe, opening hours at plan start, budget per person and distance. It caps 4 per category and always includes food.
  2. `PlanGenerator` makes **one** LLM call that chooses, orders and explains stops from that list.
  3. `validate()` rejects unknown or duplicate ids and a wrong stop count.
  4. The stops are written with `PlanService::addStop` + `autoSchedule`.
- **Providers:** `LlmRouter` tries the providers in `config('ai.providers')` order (`GeminiProvider`, `GroqProvider`; both use plain `Http`, models set by `GEMINI_MODEL`/`GROQ_MODEL`).
  - An `invalid` answer gets one "your previous answer was rejected" retry.
  - A `quota`, `unavailable` or `config` error moves on to the next provider.
  - If every provider fails, it returns null and `RuleBasedPlanner` makes the plan. That planner is the same arc every time: activity → food → finish.
  - `php artisan ai:check` tests the keys and lists the models they can use.
- **Privacy:** prompts use "Partner A/B", never names, emails or home locations. `PlanningContext::personalize()` swaps first names back into the AI's text.
- **Restaurant interests:** they only count when the cuisine maps to one (`cuisine_interests`). An unknown cuisine serves no interest.
- **Tweaks:** `StopTweaker` handles `swap|cheaper|closer|romantic|indoor|outdoor`.
  - Candidates are filtered by the action and anchored on the previous stop.
  - The AI picks one, or the rules take the top score.
  - Afterwards, `PlanService::cascadeFrom()` re-times the stop and pushes later stops back only where they'd overlap.
- **Limits and logging:** `AiUsage` gives each couple a daily limit shared by both partners (`AI_DAILY_PLANS`/`AI_DAILY_TWEAKS`). It counts real AI calls only; the rule-based planner is unlimited. Every action is logged in `ai_requests`. Responses include `planner` (`gemini|groq|rules`) and an optional `note`.
- **Tests:** they fake `gemini.test` and `groq.test` with `Http::fake`. Real keys are never called in tests.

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
- **Screen layout:** `(app)/(tabs)` holds the Home, Explore and Plans tabs (`expo-router/tabs`). Other `(app)` screens stack above them: `place/[id]`, `plan/[id]`, `plan/new`, `plan/add?id=&type=food` (stop picker), `partner` and so on.
  - Keep routes as flat files (`plan/[id].tsx`, not `plan/[id]/index.tsx`). Typed routes don't expose `/plan/[id]` for folder indexes.
- **Data hooks:** place queries live in `lib/places.ts`, plan queries in `lib/plans.ts`.
  - `usePlanAction` posts any plan mutation and stores the returned plan.
  - `usePlan` also refetches every 20 seconds as a backup for live updates.
- **Live updates (`lib/realtime.ts`):** `laravel-echo` + `pusher-js` against Reverb.
  - On native, `pusher-js` exports `{ Pusher }` instead of the class (its types don't say so). Keep the shim at the top of the file, or Android crashes right after login.
  - `usePlanUpdates` (mounted in `(app)/_layout`) invalidates plan queries on `.plan.changed`.
  - `usePlanViewers` joins the presence channel.
  - Settings come from `EXPO_PUBLIC_REVERB_KEY`/`_PORT` in `mobile/.env.local` (gitignored; see `.env.example`). The WebSocket host is the API host.
- **Pickers:** date, time and duration pickers (`components/pickers.tsx`) are chips and steppers, with no native module. The plan route map has its own native/web pair (`components/plan-map*.tsx`, layers in `lib/plan-map.ts`).
- **Map:** `components/places-map.tsx` uses `@maplibre/maplibre-react-native` v11 (`Map`, `Camera`, `GeoJSONSource`, `Layer` with style-spec props). It needs a dev build and has not yet been run on a device. `places-map.web.tsx` uses `maplibre-gl` v6. Both share the layer definitions in `lib/map.ts`.
  - Tiles come from OpenFreeMap (free, no key).
  - On web, maplibre's worker is served from `public/maplibre-gl-worker.mjs`, which the `postinstall` script copies from node_modules (gitignored). If the web map is blank with "Worker failed to load", run `npm install` or `node scripts/copy-maplibre-worker.js`.
- **API client (`lib/api.ts`):** a `fetch` wrapper that adds the bearer token. It throws `ApiError`, which carries Laravel validation errors (`err.field('email')`), and a 401 triggers sign-out.
  - The API base URL is `EXPO_PUBLIC_API_URL` if set.
  - Otherwise it uses the Expo dev host's IP on port 8000, with `10.0.2.2` for the Android emulator and `localhost` as the last fallback.
- **Auth state (`stores/auth.ts`):** a Zustand store that holds auth state and persists the token in `expo-secure-store`, or `localStorage` on web.
- **Shared UI:** `components/ui.tsx` provides `Screen`, `Title`, `Field`, `Button` and similar.
- **Theme:** the default light/dark colors live in `constants/theme.ts`; the selectable themes are in `constants/themes.ts`. `stores/theme.ts` saves the choice on the device (`system` follows light/dark), and `hooks/use-theme` returns the active or previewed palette. For light/dark checks use `useActiveTheme().dark`, not `useColorScheme`.
- **Profile tab:** account edits go through `lib/account.ts` → `AccountController` (`PATCH /api/me`, `PUT /api/me/password`, `PUT|DELETE /api/me/avatar`). Uploaded pictures are cropped by `Services/Auth/Avatars` and served from the public `GET /api/avatars/{file}`. `avatar_url` is server-relative for uploads, so render it with `components/avatar.tsx`.
- **Path alias:** `@/*` maps to `src/*`.

### UI design

Use the `datemate-design` skill (`.claude/skills/datemate-design/SKILL.md`) for any UI change.

### Expo rules (from `mobile/AGENTS.md`)

- Expo SDK 58 is newer than most training data. Check the versioned docs (`https://docs.expo.dev/versions/v58.0.0/`, `https://docs.expo.dev/llms.txt`) before using Expo or React Native APIs.
- `ios/` and `android/` are generated (Continuous Native Generation). Never edit them; configure native behavior through `app.json` and config plugins.
- Libraries with native code need a development build, because Expo Go won't load them. This includes the planned MapLibre map and Google/Apple sign-in. Build with `npx expo run:android` or EAS.
- The app's deep-link scheme is `datemate`, which will be used for invite links (`datemate://invite/{token}`).

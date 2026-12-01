# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

DateMate is a date and outing planner for the Philippines market (currency ₱). People plan **solo**, with their **partner**, or with any of their **circles** (named groups of up to 10; a person can be in many). Each plan picks who it's for. They link accounts, set interests, browse spots on a map, and co-plan with AI. The output is a shared, scheduled, mapped itinerary with a checklist. It is a monorepo:

- `api/`: Laravel 12 (PHP 8.3) REST API. Sanctum bearer tokens, Reverb WebSockets, PostgreSQL + PostGIS, Redis (via `predis`, since the `phpredis` extension isn't installed).
- `mobile/`: Expo SDK 58 / React Native 0.88, Expo Router, TypeScript, Zustand, TanStack Query.
- `infra/`: `docker-compose.yml` runs postgis, redis, mailpit and osrm. `osrm` is behind the `routing` profile and needs `infra/osm/prepare-osrm.sh` run once first.

Phases 1 (auth), 2 (partner invites, interests, preferences), 3 (OSM places, Explore map, place details, favorites, price reports), 4 (shared date plans: schedule, travel times, checks, checklist, live sync) and 5 (AI planner: Gemini → Groq → rule-based, plus per-stop tweaks) are built, plus partner/circles and per-plan audiences. Still to come: polish (notifications, history, empty states). The full approved plan, with the data model and module names, is at `C:\Users\My PC\.claude\plans\hey-so-i-want-vectorized-cookie-of-4373f915-17cf-4f24-9bb4-ae8b891b095c.md`.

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
php artisan db:seed --class=DevUserSeeder          # verified test users ana@/ben@/cara@/dan@/eli@/fay@datemate.test, password "password"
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
- If a saved address stops answering (an expired tunnel), `hydrate` switches back to the built-in address when that one answers. The "Can't reach the server" screen names the address it tried and always offers "Sign out", because it replaces every route (even `/sign-in`).
- The server form accepts `localhost` or a LAN IP (`192.168.1.20`) and turns them into `http://…:8000`; other hosts default to `https://`. On a phone, `localhost` is the phone itself, so the form tells you to use the PC's Wi-Fi address.

Free hosting with no card: `DEPLOY-FREE.md`. Render runs `api/Dockerfile.render` (PHP-FPM + Reverb + Caddy in one container, `api/docker/render/`), with Neon for Postgres, S3-compatible storage for uploads (`UPLOADS_DISK=s3`, config `filesystems.uploads`, used by `Avatars` and `PlacePhotos`), Brevo's HTTPS API for email (`MAIL_MAILER=brevo`, `BREVO_API_KEY`, registered in `AppServiceProvider`; Render blocks SMTP), no Redis (database cache, sync queue) and no OSRM (an empty `OSRM_URL` means estimates). Settings are in `api/.env.render.example`. The Oracle one-server setup is `DEPLOY.md`.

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

### API partner, circles and profile

- **Route protection:** routes outside `/api/auth` require `auth:sanctum` plus the `verified.email` middleware alias (`EnsureEmailIsVerified`, returns 403 JSON).
- **Model:** a user has at most one **partner** (a couple of 2) and can be in any number of **circles** (named groups, up to `Couple::GROUP_MAX` = 10 people, at most `Couple::MAX_CIRCLES` = 20 per user), like Life360 circles. Each plan picks its own audience (see "Who a plan is for"), so being in circles never stops anyone planning solo or as a couple.
  - Both live in the `couples` tables (`couples`, `couple_members`, `couple_invites`). `couples.kind` is `couple` or `group`; circles also have `name` and `emoji`, and `created_by` is who runs them. `couple_members` is unique per `(couple_id, user_id)`; "one partner" is enforced in `CoupleService`.
  - `User::couple()` is the partner link only; `User::circles()` the circles (newest joined first); `User::partner()` and `User::coupleIds()` (user + partner) are what saved spots, photos, the daily AI limit and "for us" matching share. Don't use the circles for those.
  - `User::mode()` is only who the user *usually* plans for (`user_preferences.party`: solo, couple or group, default couple): the default audience of new plans. `PUT /api/me/mode` and `PUT /me/preferences` (optional `party`, sent only during onboarding) set it.
- **Partner (`CoupleController`, `/couple`):** creating an invite starts a one-person couple if needed; a partner invite works once. Accepting deletes the joiner's own one-person couple and is a 409 if they already have a partner. Unlinking removes both members and sets `couples.ended_at` (row kept for history) and never touches circles.
- **Circles (`CircleController`, `/circles`):** `GET /circles` (with `upcoming_plans` counts and `max_circles`), `POST /circles {name, emoji}` (returns it with a fresh code), `GET /circles/{id}` (with its upcoming `plans`), `PATCH /circles/{id}` (any member renames), `POST /circles/{id}/invites` (new code; old one stops), `DELETE /circles/{id}/members/me` (leave), `DELETE /circles/{id}/members/{userId}` (only the one who runs it). Non-members get 404.
  - A circle code keeps working for 48 hours, until the circle is full. Joining twice is a 422.
  - When the person running it leaves, whoever joined first takes over. The last one out deletes the circle; its plans stay with their creators (`group_id` becomes null).
- **Invites (both kinds):** `GET /invites/{code}` previews `kind`, a circle's `name`/`emoji`, `member_count` and `already_member`. `POST /invites/accept` returns `{kind, couple}` or `{kind, circle}`. Invites accept either the 6-digit `code` or the 40-character link `token` in the same `invite` field. Lookups use the `invites` rate limiter (5/min, 30/hour per user), because 6-digit codes are guessable. Only one code per couple or circle is open at a time.
- **Errors:** `Services/Couples/CoupleService` holds all of this and throws `CoupleException`, which renders its own JSON status (403 = not allowed, 404 = not found, 409 = already linked or at a limit, 422 = bad or expired invite).
- **Onboarding flags:** `UserResource` exposes `onboarded` (at least 3 interests and a saved preferences row), `has_partner` (partner linked), `mode` and `circles_count`. The app's navigation depends on `onboarded`.
- **Resource:** `CoupleResource` (couples and circles) has `kind`, `name`, `emoji`, `max_members`, `owner_id`/`is_owner`, `linked` (2 or more members), `complete` (full), `invite` (while not full) and members (owner first, with `joined_at`). `shared_interests` are the ones at least two members picked (for a couple, the intersection), most-picked first, each with a `count`. Interest weight is 1 = like, 2 = love, and the API allows up to 3.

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
  - `match=us` (older name: `couple`) uses the interests you share with your partner, or both of yours if you share none (yours alone without a partner).
- **Favorites:** stored per user. Shared views combine yours and your partner's (not circles'). `saved_by_others` is a boolean in `/favorites` and a list of names in place details.
- **Photos (`PlacePhotos`):** `PlaceResource.photo` is the couple's newest upload, else a Wikimedia one. Uploads (`place_photos`) are visible to the uploader and their current partner (each upload carries a `by` first name), and served by expiring relative signed links. The importer never prunes a place with uploads. `php artisan places:photos` (`OpenPhotoFinder`) fills `place_open_photos` from Commons file tags and a place's own Wikidata image, free licenses only, and the credit must stay visible. No brand logos, scraping or Google photos. Pictures render through `components/place-photo.tsx`.

### API plans (`app/Services/Plans`)

- **Who a plan is for:** `date_plans.party_type` is `solo`, `couple` or `group` (with `group_id`, one of the creator's circles), set by `Services/Plans/PlanAudience` on create (default from `User::mode()`, falling back to solo when "group" has no circle), on `PATCH /plans/{id}` and in `POST /plans/{id}/generate`. Only the creator can change it (`can_change_party`; others get a 422). A new audience resets `party_size` unless one is sent, and the old members get a `.plan.changed` too.
- **Visibility:** solo plans are the creator's only; couple plans the creator's and their current partner's; group plans the creator's and the circle's current members' (`DatePlan::memberIds()`, `visibleTo()`, `canBeAccessedBy()`). Unlinking or leaving a circle hides those plans from whoever left, and invite or unlink logic can't cascade-delete plans. Inaccessible plans return 404. Responses include `party: {type, group}`.
- **Party size:** `date_plans.party_size` (1 to `DatePlan::MAX_PARTY` = 20) is how many people go, which can be more than the app users. It defaults from `DatePlan::defaultSize()`: solo 1, couple 2, a circle its member count (at least 2). Stop costs are per person. The estimated total, the `over_budget` check, the AI's budget per person and the price report from `spent_total` all use the party size. `DatePlan::partyLabel()` gives "for you", "for two" or "for 5".
- **Listing:** `GET /plans` never returns every plan. With `from`/`to` (366 days at most, 500 rows) it returns `{plans, truncated}` oldest first. Without them it returns `{upcoming, past}`, 6 each. Each line has a `cover` taken from one of its stops. The app uses `usePlansInRange` for the calendar's visible weeks and for "See all" one year at a time.
- **Stops:** `plan_stops` store `start_time` and `duration_min`, plus cached `travel_min`/`travel_m` from the previous located stop.
  - `PlanService::addStop()` sets defaults: duration from `config('places.durations')`, cost from the price midpoint per person, and a start time right after the previous stop plus travel, rounded up to 5 minutes.
  - Custom stops (`custom_name`, no place) don't affect travel.
- **Routing (`RoutingService`):** one request per leg, cached for a week per pair of points. Sources in order: OpenRouteService (`ORS_API_KEY`, `driving-car` or `foot-walking`, with turn-by-turn steps; a 429/403/5xx sets `ors:down` for 15/5 minutes), self-hosted OSRM (driving only, no steps; `osrm:down` for 5 minutes), then a straight-line estimate. Driving time × 1.4 for PH traffic; commute is that × 1.3 + 10 minutes, and commute legs under ~800 m are walked. The plan's `route` is one LineString through every leg (`source: ors|osrm|estimate`, the weakest leg) plus `legs` (`from_stop`, `to_stop`, `mode` drive|walk, `minutes`, `meters`, `source`, `steps`, and `start`/`end` indexes into the coordinates). The plan page's map (layers in `lib/plan-map.ts`) draws rides solid and walks dotted with an outline and `>` arrows (other arrow glyphs aren't in OpenFreeMap's fonts), and the Route tab (`RouteList`) lists each leg with its steps and a Google Maps link. When a leg falls back, `route.problem` (`no_key|bad_key|quota|unavailable|no_route`) and `problem_text` say why, the Route tab shows it, and failures are logged as warnings. `php artisan routing:check` (run on every Render start) tests the key with one real route. Tests blank `ORS_API_KEY`/`OSRM_URL` in `phpunit.xml` and fake `ors.test`.
- **Live directions:** `POST /plans/{id}/directions {lat, lng, stop_id}` (its own 20/min limit) routes from the caller's position to one stop. It passes `private: true` to `RoutingService`, so positions are never cached, stored or logged. On the plan page, `lib/use-live-guide.ts` watches the position (`lib/watch-position*.ts`; web uses the browser API, not expo-location) only while that screen is in front. It says which stop you're at (`lib/live-guide.ts`, ~75 m), otherwise routes to the first unfinished stop, and asks again only when you leave the line or the target changes (at most every 20 s). `PlanMap` shows your picture and the route as a flat see-through line in the theme color with a thin white edge, with a soft shine passing toward the destination (`routeLayers`, `sheenLayer` and `sheenGradient` in `lib/plan-map.ts`: a `line-gradient` over a one-line `lineMetrics` source, redrawn each frame; a still line with arrows with reduced motion).
- **Checks (`PlanValidator`):** rule-based, no AI. Issue types are `tight`, `gap`, `closed`, `closes_early`, `over_budget` and `no_meal`, and each can carry a `fix` (`set_start`, `auto_schedule`, `add_food`) that the app applies with one tap. The validator runs inside `PlanResource`, so every plan response includes fresh issues.
- **Responses:** every plan mutation endpoint returns the full fresh `PlanResource` and calls `PlanBroadcaster::changed()`.
  - `PlanBroadcaster::changed()` sends `PlanChanged` (`ShouldBroadcastNow`, `.plan.changed` on `private-user.{id}` for every member).
  - Broadcast failures are caught, so edits work when Reverb is down.
- **Channel auth:** `POST /api/broadcasting/auth` with Sanctum, set up via `withBroadcasting` in `bootstrap/app.php`. Channels are `user.{id}` (private) and `plan.{id}` (presence: who's viewing).
- **Replacing a stop:** `PATCH /stops/{id}` with `place_id` puts a chosen place in that slot (`PlanService::replacePlace`, also used by the AI tweaks): new default length and cost, no AI reason, travel and later times updated. A finished stop is a 422. The app opens the stop picker as `plan/add?id=&replace={stopId}`.
- **Completing stops:** marking a stop done with `spent_total` also writes the user's place price report (`spent / party_size`) and syncs plan status (`planned → in_progress → done`).

### API AI planner (`app/Ai`, `config/ai.php`)

- **One AI call, chosen from real places:** the AI never searches places itself.
  1. `Planning\CandidateFinder` picks about 25 real places near the area. It scores them by the interest weights of everyone the plan is for (+2 if two or more like it; circles are scaled back to a couple's range), vibe, opening hours at plan start, budget per person and distance. It caps 4 per category and always includes food.
  2. `PlanGenerator` makes **one** LLM call that chooses, orders and explains stops from that list.
  3. `validate()` rejects unknown or duplicate ids and a wrong stop count.
  4. The stops are written with `PlanService::addStop` + `autoSchedule`.
- **Providers:** `LlmRouter` tries the providers in `config('ai.providers')` order (`GeminiProvider`, `GroqProvider`; both use plain `Http`, models set by `GEMINI_MODEL`/`GROQ_MODEL`).
  - An `invalid` answer gets one "your previous answer was rejected" retry.
  - A `quota`, `unavailable` or `config` error moves on to the next provider.
  - If every provider fails, it returns null and `RuleBasedPlanner` makes the plan. That planner is the same arc every time: activity → food → finish.
  - `php artisan ai:check` tests the keys and lists the models they can use.
- **Privacy:** prompts use "Partner A/B" for couples and "Person A/B/C…" for solo and groups (`PlanningContext::label()`), never names, emails or home locations. `PlanningContext::personalize()` swaps first names back into the AI's text.
- **Audience in prompts:** `PlanningContext::for()` takes the people from the plan's audience (the asker, their partner, or the circle's members in join order). The couple system prompt is unchanged; solo and circle plans get their own (`PlanningContext::outing()`, `mode` = the plan's `party_type`, `partySize()`), and the rule-based summary says date, solo outing or group outing.
- **Restaurant interests:** they only count when the cuisine maps to one (`cuisine_interests`). An unknown cuisine serves no interest.
- **Tweaks:** `StopTweaker` handles `swap|cheaper|closer|romantic|indoor|outdoor`.
  - Candidates are filtered by the action and anchored on the previous stop.
  - The AI picks one, or the rules take the top score.
  - Afterwards, `PlanService::cascadeFrom()` re-times the stop and pushes later stops back only where they'd overlap.
- **Limits and logging:** `AiUsage` gives each person a daily limit shared with their partner (not with circles) (`AI_DAILY_PLANS`/`AI_DAILY_TWEAKS`). It counts real AI calls only; the rule-based planner is unlimited. Every action is logged in `ai_requests`. Responses include `planner` (`gemini|groq|rules`) and an optional `note`.
- **Tests:** they fake `gemini.test` and `groq.test` with `Http::fake`. Real keys are never called in tests.

### Mobile (`mobile/src`)

- **Routing:** `app/_layout.tsx` hydrates auth, then picks a route group with `Stack.Protected` guards. Navigation follows from auth state, so screens don't redirect manually after login or onboarding.
  - Signed out → `(auth)`, whose initial route `welcome` is set via `unstable_settings`.
  - Signed in but unverified → `verify-email`.
  - Every `Stack.Protected` passes `redirectTo={home}` (the route for the current state). Without it, a closing guard falls back to the first open screen by file name, which is the always-open `server` screen, not `verify-email`.
  - Verified but not onboarded → `onboarding/`.
  - Onboarded → `(app)`.
  - Onboarding is a real path segment, not a group, so `/onboarding/interests` doesn't collide with `(app)/interests`.
- **Invite links:** `invite/[token]` is unguarded. It either opens `(app)/join` or saves the token with `pendingInvite`, and Home offers it later.
- **Server data:** lives in TanStack Query hooks in `lib/queries.ts`. Mutations push the returned `user` into the auth store so the navigation guards update.
- **Waiting for a partner:** `useCouple` polls every 4 seconds while a partner invite is open, including in the background. `useCircle(id)` refetches every 15 seconds.
- **People tab:** the `partner` route (`app/(app)/(tabs)/partner.tsx`, titled "People") is a mind map (`components/people-map.tsx`) with details under it. Tapping the partner shows the couple card (or the invite), a circle opens its members around it with the whole circle under the map (`components/circle-view.tsx`; there is no separate circle page), "Add" shows new circle and "Join with a code", and nothing picked lists everyone. A star marks where new plans start (`useSetMode`: partner or circles; for circles it's the newest joined). There's no "Just me" choice here or in onboarding; solo is picked per plan. The map's lines are rotated Views (no SVG library). `circle/new.tsx` creates one (name + `components/emoji-picker.tsx`). Creating or joining a circle goes to `/partner?circle={id}`, which picks it. The circle view, top to bottom: name with rename, "Plan with this circle" (`/plan/new?group=`), upcoming plans (`components/circle-plans.tsx`; scrolls inside), shared interests (`components/interest-bubbles.tsx`: squishy 3D balls on a map you drag and zoom, bigger the more members picked it. They are SVG paths from `react-native-svg` (native code, so Android needs a new build); `lib/bubble-pack.ts` packs them the same way every time, fills gaps with blank balls, flattens them where they press, and springs them back after one is dragged; `lib/bubble-shades.ts` gives each its own brightness and saturation, keeping text at 4.5:1), people (the owner can remove), its invite (`components/invite-code.tsx`), where new plans start, and leaving. Plans, people and invite fold up (`components/fold-card.tsx`). Hooks are in `lib/queries.ts` (`useCircles`, `useCircle`, `useCreateCircle`, …); plan edits and live updates also refresh `['circles']`.
- **QR invites:** `InviteCode` shows the invite link as a QR code (`components/qr-code.tsx`: `qrcode-generator` drawn with Views, always black on white) above the 6-digit code. `(app)/scan.tsx` (opened from the People tab's join card and partner invite) reads it with `expo-camera`, which is native code, so Android needs a new build. `readInvite` (`lib/invite.ts`) accepts only invite links and 6-digit codes, then `/join` asks to confirm. `expo-image-picker`'s `cameraPermission` must not be `false` in `app.json`: that blocks the camera for the whole app.
- **Who's going:** `components/audience-picker.tsx` (Just me / me and my partner / each circle / "＋ New circle") is used on `plan/new`, in the AI planner (`components/ai-planner.tsx` sends `party_type`/`group_id`/`party_size` with the generate call) and in the plan page's Edit panel, for the creator only. `audienceLabel()` in `lib/plans.ts` shows it ("🎤 Barkada · 4 people"). `user.mode` only sets defaults and copy (Home's partner or circle nudge, titles).
- **Screen layout:** `(app)/(tabs)` holds the Home, Explore, Saved and People tabs (`expo-router/tabs`). Settings is `(app)/profile` (route `/profile`), not a tab: it opens from the avatar on Home. There's no Plans tab: Home has the plans calendar and the upcoming and past lists. The tab bar is `components/floating-tab-bar.tsx`, which floats over the screens with a raised "New plan" button in the middle. Tab screens must stay clear of it: `Screen` pads itself, and other layouts use `useTabBarSpace()` (as Explore does) plus the bottom safe-area inset. Other `(app)` screens stack above them: `place/[id]`, `plan/[id]`, `plan/new`, `plan/add?id=&type=food` (stop picker), `profile` and so on. `plan/new` also takes `?with=partner` or `?group=` to preselect who's going.
  - Keep routes as flat files (`plan/[id].tsx`, not `plan/[id]/index.tsx`). Typed routes don't expose `/plan/[id]` for folder indexes.
- **Data hooks:** place queries live in `lib/places.ts`, plan queries in `lib/plans.ts`.
  - `usePlanAction` posts any plan mutation and stores the returned plan.
  - `usePlan` also refetches every 20 seconds as a backup for live updates.
- **Live updates (`lib/realtime.ts`):** `laravel-echo` + `pusher-js` against Reverb.
  - On native, `pusher-js` exports `{ Pusher }` instead of the class (its types don't say so). Keep the shim at the top of the file, or Android crashes right after login.
  - `usePlanUpdates` (mounted in `(app)/_layout`) invalidates plan queries on `.plan.changed`.
  - `usePlanViewers` joins the presence channel.
  - Settings come from `EXPO_PUBLIC_REVERB_KEY`/`_PORT` in `mobile/.env.local` (gitignored; see `.env.example`). The WebSocket host is the API host.
- **Pickers:** date, time and duration pickers (`components/pickers.tsx`) are chips and steppers, with no native module. `TimeStepper`'s time can also be typed (`parseTime` in `lib/plans.ts`); `live` takes it while typing, for forms that save nothing yet. The plan route map has its own native/web pair (`components/plan-map*.tsx`, layers in `lib/plan-map.ts`).
- **Stepper saves (`lib/plan-edits.ts`):** on the plan page, start times, stop lengths and the people count go through `editPlan`, not `usePlanAction`: they show at once (`usePlanWithEdits` lays them over the server's plan) and are sent 800 ms after the last tap, or when the page is left or hidden. Call `flushPlanEdits(planId)` before any other change to a plan. Plan mutations share a `planScope`, so one plan's saves run one at a time, in order.
- **Map:** `components/places-map.tsx` uses `@maplibre/maplibre-react-native` v11 (`Map`, `Camera`, `GeoJSONSource`, `Layer` with style-spec props). It needs a dev build and has not yet been run on a device. `places-map.web.tsx` uses `maplibre-gl` v6. Both share the layer definitions in `lib/map.ts`. Place markers are per-category pin images (`assets/pins/*@3x.png`, listed in `lib/pins.ts`) whose icons match `lib/category-icons.ts`; a new category needs a pin and an entry in both, or it shows the default pin.
  - Tiles come from OpenFreeMap (free, no key).
  - On web, maplibre's worker is served from `public/maplibre-gl-worker.mjs`, which the `postinstall` script copies from node_modules (gitignored). If the web map is blank with "Worker failed to load", run `npm install` or `node scripts/copy-maplibre-worker.js`.
- **API client (`lib/api.ts`):** a `fetch` wrapper that adds the bearer token. It throws `ApiError`, which carries Laravel validation errors (`err.field('email')`), and a 401 triggers sign-out.
  - The API base URL is `EXPO_PUBLIC_API_URL` if set.
  - Otherwise it uses the Expo dev host's IP on port 8000, with `10.0.2.2` for the Android emulator and `localhost` as the last fallback.
- **Auth state (`stores/auth.ts`):** a Zustand store that holds auth state and persists the token in `expo-secure-store`, or `localStorage` on web.
- **Shared UI:** `components/ui.tsx` provides `Screen`, `Title`, `Field`, `Button` and similar.
- **Errors and loading:** never print errors in the page. `ErrorText`/`AuthError` render nothing and raise a glass toast (`stores/toast.ts`; `components/toast.tsx` `ToastHost` in the root layout). `ToastHost` also shows a "Saving…" pill for slow mutations, `lib/query-client.ts` toasts failed mutations (not 422s), and `api()` times out after 90 seconds. The design skill has the rules.
- **Plan page:** `plan/[id].tsx` is a full-screen route map with floating glass panels, like Explore: a top bar that opens to the summary, the live-location status, and a bottom panel with Schedule, Route and Checklist tabs that hides (a left column from 900 px). The design skill has the rules. `components/partner-viewing.tsx` shows the picture of whoever else has the same plan open (the first one, with "+N"; presence channel; pictures come from `useCouple` and `useCircles`).
- **Glass:** the app is glassmorphism. `components/glass.tsx` is the only place that uses `expo-blur` (`GlassBackdrop`, `GlassFill`, `GlassNest`); the design skill has the rules. `expo-blur` is native code, so Android needs a new development build or APK. On Android (12+), only panels with a blur target blur: those over a screen's still background and, through `GlassLiveBackdrop`, Explore's panels over its map (not yet confirmed on a device). The bottom bar has no target and stays nearly solid.
- **Theme:** the default light/dark colors live in `constants/theme.ts`; the selectable themes are in `constants/themes.ts`. `stores/theme.ts` saves the choice on the device (`system` follows light/dark), and `hooks/use-theme` returns the active or previewed palette. For light/dark checks use `useActiveTheme().dark`, not `useColorScheme`.
- **Profile screen:** account edits go through `lib/account.ts` → `AccountController` (`PATCH /api/me`, `PUT /api/me/password`, `PUT|DELETE /api/me/avatar`). Uploaded pictures are cropped by `Services/Auth/Avatars` and served from the public `GET /api/avatars/{file}`. `avatar_url` is server-relative for uploads, so render it with `components/avatar.tsx`.
- **Path alias:** `@/*` maps to `src/*`.

### UI design

Use the `datemate-design` skill (`.claude/skills/datemate-design/SKILL.md`) for any UI change.

### Expo rules (from `mobile/AGENTS.md`)

- Expo SDK 58 is newer than most training data. Check the versioned docs (`https://docs.expo.dev/versions/v58.0.0/`, `https://docs.expo.dev/llms.txt`) before using Expo or React Native APIs.
- `ios/` and `android/` are generated (Continuous Native Generation). Never edit them; configure native behavior through `app.json` and config plugins.
- Libraries with native code need a development build, because Expo Go won't load them. This includes the planned MapLibre map and Google/Apple sign-in. Build with `npx expo run:android` or EAS.
- The app's deep-link scheme is `datemate`, which will be used for invite links (`datemate://invite/{token}`).

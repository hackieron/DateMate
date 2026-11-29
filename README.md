# DateMate

Couple date planner: link with your partner, browse date spots on a map, and plan dates together with AI help.

- `api/` — Laravel 12 API (Sanctum auth, Reverb real-time), PostgreSQL + PostGIS
- `mobile/` — Expo (React Native) app
- `infra/` — Docker services: Postgres/PostGIS, Redis, Mailpit, OSRM routing

## Status

Done:
- **Phase 1:** sign-up with a 6-digit email code, plus server-side checks for Google and Apple sign-in.
- **Phase 2:** partner invites, interests, and date-style preferences.
- **Phase 3:** about 67k date spots from OpenStreetMap, an Explore map with filters, place details, saved spots, and couples' price reports.
- **Phase 4:** shared date plans with a timed schedule, real travel times (self-hosted OSRM), budget, opening-hours and meal checks with one-tap fixes, a route map, a shared checklist, tracking what you spent, and live sync between partners (Laravel Reverb).

- **Phase 5:** "Plan it for us". Pick an area, a vibe and the number of stops, and DateMate builds the whole date from real nearby places that fit both partners, with reasons for each stop. Each stop also gets one-tap Swap, Cheaper, Closer, More romantic and Indoor/Outdoor buttons.

Next: polish (notifications, date history, empty states).

## Free AI setup (optional)

Without keys, plans come from DateMate's built-in rule-based planner, which is free, instant and unlimited. To turn on AI planning:
1. Get a free key from Google AI Studio (https://aistudio.google.com/apikey) and/or GroqCloud (https://console.groq.com/keys).
2. Put them in `api/.env` as `GEMINI_API_KEY=` and `GROQ_API_KEY=`.
3. Run `php artisan ai:check` in `api/`. It tests each key and lists the models you can use. If the default model isn't listed, set `GEMINI_MODEL=` / `GROQ_MODEL=`.

Each couple gets 5 AI plans and 20 AI tweaks per day by default (`AI_DAILY_PLANS`, `AI_DAILY_TWEAKS`). After that, the built-in planner takes over.

## Optional extras

- **Real travel times:** run `bash infra/osm/prepare-osrm.sh` once, then `docker compose -f infra/docker-compose.yml --profile routing up -d osrm`. Without it, travel times are estimated from distance.
- **Live updates between partners:** run `php artisan reverb:start --host=0.0.0.0 --port=8080` in `api/`, and copy `mobile/.env.example` to `mobile/.env.local` with `EXPO_PUBLIC_REVERB_KEY` set to `REVERB_APP_KEY` from `api/.env`. Without it, plans refresh every 20 seconds.

## Loading date spots

Run these once, and again whenever you want fresher map data:

```
curl -L -o infra/osm/data/philippines-latest.osm.pbf https://download.geofabrik.de/asia/philippines/philippines-latest.osm.pbf
cd api
php artisan places:extract   # needs Docker; about 2 minutes
php artisan places:import    # about 1 minute
```

## One-time setup (Windows)

1. Turn on the Postgres driver in PHP: in `C:\laragon\bin\php\php-8.3.30-Win32-vs16-x64\php.ini`, remove the `;` in front of `extension=pdo_pgsql` and `extension=pgsql`.
2. Start Docker Desktop, then from the repo root:
   ```
   docker compose -f infra/docker-compose.yml up -d
   ```
3. API:
   ```
   cd api
   php artisan migrate
   php artisan serve
   ```
   Emails (verification codes) show up in Mailpit at http://localhost:8025.
4. Mobile:
   ```
   cd mobile
   npm run web        # quick check in the browser
   npm run android    # Android emulator / device
   ```
   On a real phone, create `mobile/.env` with `EXPO_PUBLIC_API_URL=http://<your-PC-LAN-IP>:8000` and run the API with `php artisan serve --host=0.0.0.0`.

## Tests

```
cd api && php artisan test
cd mobile && npx tsc --noEmit && npx expo lint
```

## Google / Apple sign-in

The API already verifies Google and Apple ID tokens. To turn them on, create OAuth client IDs (Google Cloud Console, free) and put them in `api/.env` as `GOOGLE_CLIENT_IDS` (comma-separated) and `APPLE_CLIENT_IDS`. The mobile buttons get added once those IDs exist, since they need a development build.

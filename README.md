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

Next phases: shared plans with a schedule and checklist, then the free AI planner (Gemini + Groq).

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

# Deploying DateMate

The backend runs on one free cloud server: API, Postgres/PostGIS, Redis, live updates (Reverb), routing (OSRM) and HTTPS (Caddy), all in Docker. You then build an Android app that points at it.

Cost: ₱0 for the server, the web address and Android APK builds. Optional later: Google Play US$25 one-time, Apple US$99/year.

Oracle asks for a card to verify you. For hosting with no card at all (Render + Neon, fewer features), see [DEPLOY-FREE.md](DEPLOY-FREE.md).

---

## Part A: Get a free server (Oracle Cloud Always Free)

1. Sign up at https://www.oracle.com/cloud/free/. A card is asked for to verify you; Always Free resources aren't charged. Pick a home region close to the Philippines, such as **Singapore**. You can't change the region later.
2. Go to **Compute → Instances → Create instance**:
   - Image: **Ubuntu 24.04**
   - Shape: **Ampere (VM.Standard.A1.Flex)**, with **2 OCPU and 12 GB RAM** (Always Free allows up to 4 and 24)
   - Add your SSH key (download the generated one if you don't have one)
   - Create it, then copy the **Public IP address**.
3. Open the web ports: **Instance → Subnet → Security List → Add Ingress Rules**, source `0.0.0.0/0`, TCP ports **80** and **443**.
4. Connect from Windows PowerShell:
   ```
   ssh -i C:\path\to\your-key.key ubuntu@YOUR_SERVER_IP
   ```
5. On the server, open the firewall and install Docker:
   ```
   sudo iptables -I INPUT -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT -p tcp --dport 443 -j ACCEPT
   sudo apt-get update && sudo apt-get install -y iptables-persistent git
   sudo netfilter-persistent save
   curl -fsSL https://get.docker.com | sudo sh
   sudo usermod -aG docker ubuntu
   exit
   ```
   Then reconnect with ssh so the Docker group applies.

## Part B: Get a free web address (DuckDNS)

1. Sign in at https://www.duckdns.org and create a subdomain, for example `datemate` → **datemate.duckdns.org**.
2. Set its IP to your server's public IP and save.
3. Check that it works: `ping datemate.duckdns.org` should show your server IP.

## Part C: Put the code on the server

1. Push this repo to a **private** GitHub repo from your PC. Your `.env` files are not included, which is how it should be.
2. On the server:
   ```
   git clone https://github.com/YOU/DateMate.git
   cd DateMate
   ```

## Part D: Configure

1. Server-level settings:
   ```
   cp infra/.env.prod.example infra/.env.prod
   nano infra/.env.prod
   ```
   Set `DOMAIN=datemate.duckdns.org` and a long random `DB_PASSWORD`. You can generate one with `openssl rand -hex 24`.
2. App settings:
   ```
   cp api/.env.production.example api/.env
   nano api/.env
   ```
   Fill in:
   - `APP_URL=https://datemate.duckdns.org`
   - `DB_PASSWORD`: the **same** value as in step 1
   - `MAIL_*`: your Gmail and **a new Gmail app password** just for the server
   - `REVERB_APP_ID`, `REVERB_APP_KEY`, `REVERB_APP_SECRET`: new random values (`openssl rand -hex 10` each). Write down `REVERB_APP_KEY`; the app needs it.
   - Optional: `GEMINI_API_KEY` / `GROQ_API_KEY`

   Save with Ctrl+O, Enter, then Ctrl+X.

## Part E: Map data (one time, about 10 minutes)

```
cd ~/DateMate
bash infra/osm/prepare-osrm.sh

docker run --rm -v "$PWD/infra/osm/data:/data" debian:bookworm-slim sh -c '
  apt-get update -qq && apt-get install -y -qq osmium-tool >/dev/null &&
  osmium tags-filter /data/philippines-latest.osm.pbf \
    nwr/amenity nwr/shop nwr/leisure nwr/tourism nwr/historic nwr/natural nwr/sport \
    -o /data/places.osm.pbf --overwrite &&
  osmium export /data/places.osm.pbf -f geojsonseq -a type,id --geometry-types=point,polygon \
    -o /data/places.geojsonseq --overwrite'
```
The first command downloads the Philippines map and prepares routing. The second pulls out the places (the importer keeps only date spots).

## Part F: Start everything

```
cd ~/DateMate
alias dm='docker compose -f infra/docker-compose.prod.yml --env-file infra/.env.prod'
dm build
dm run --rm --no-deps app php artisan key:generate --show
```
Copy the printed `base64:...` value into `APP_KEY=` in `api/.env` (`nano api/.env`), then:
```
dm up -d --force-recreate
dm exec app php artisan migrate --force
dm exec app php artisan db:seed --force
dm exec app php artisan places:import /osm/places.geojsonseq
dm exec app php artisan config:cache
dm exec app php artisan route:cache
```

Check it:
- Open **https://datemate.duckdns.org/up** in a browser. It should say the application is up, with a padlock (HTTPS).
- `dm exec app php artisan ai:check` checks the AI keys, if you added them.
- `dm ps` should show all services running. Use `dm logs -f app` to watch logs.

To put `alias dm=...` in `~/.bashrc` so it's always there, run `echo "alias dm='docker compose -f ~/DateMate/infra/docker-compose.prod.yml --env-file ~/DateMate/infra/.env.prod'" >> ~/.bashrc`.

## Part G: Build the Android app

On your PC:
1. Edit `mobile/eas.json`. In both `preview` and `production`, replace `https://YOUR-DOMAIN` with `https://datemate.duckdns.org`, and `YOUR-REVERB-APP-KEY` with the `REVERB_APP_KEY` from Part D.
2. Create a free account at https://expo.dev, then run:
   ```
   cd C:\dev\DateMate\mobile
   npx eas-cli@latest login
   npx eas-cli@latest init
   npx eas-cli@latest build -p android --profile preview
   ```
3. When the build finishes (about 15–20 minutes on the free queue), EAS gives you a link and a QR code to download the **APK**. Install it on Android phones. You may need to allow "Install unknown apps".

This is the first real phone build, so test the maps, location and sign-in carefully.

### Later: Google Play
`npx eas-cli@latest build -p android --profile production` makes a Play Store bundle (`.aab`). It needs a Google Play developer account (US$25 one-time). Then run `npx eas-cli@latest submit -p android`.

### iOS
iOS needs an Apple Developer account (US$99/year): `npx eas-cli@latest build -p ios`.

---

## Updating after code changes

```
cd ~/DateMate && git pull
dm up -d --build
dm exec app php artisan migrate --force
dm exec app php artisan config:cache && dm exec app php artisan route:cache
```
App changes: build a new APK (Part G, step 2), or use `eas update` for JS-only changes.

## Backups (do this)

Nightly database backup, keeping 14 days:
```
mkdir -p ~/backups
crontab -e
```
Add this line:
```
0 3 * * * docker exec datemate-prod-postgres-1 pg_dump -U datemate datemate | gzip > ~/backups/datemate-$(date +\%F).sql.gz && find ~/backups -mtime +14 -delete
```
Copy a backup to your PC now and then: `scp -i your-key.key ubuntu@IP:~/backups/*.gz .`

## Fresher map data (monthly)

Re-run Part E, then `dm restart osrm` and `dm exec app php artisan places:import /osm/places.geojsonseq`.

## Troubleshooting

| Problem | Fix |
|---|---|
| Browser can't reach the site | Check the Oracle security list (80/443), the `iptables` rules, and that DuckDNS points at the right IP |
| No padlock / certificate error | `dm logs caddy`. The DuckDNS name must resolve to the server before Caddy can get a certificate |
| 500 errors | `dm logs app` and `dm exec app tail -50 storage/logs/laravel.log` |
| No live updates in the app | `REVERB_APP_KEY` in `eas.json` must match `api/.env`; check `dm logs reverb` |
| Travel times say "estimate" | `dm logs osrm`; Part E must have finished |
| No verification emails | Check the Gmail app password in `api/.env`, then `dm up -d --force-recreate` and `dm exec app php artisan config:cache` |
| Changed `api/.env` but nothing changed | Settings are read when containers start: `dm up -d --force-recreate`, then `dm exec app php artisan config:cache` |

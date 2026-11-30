# Free hosting with no card (Render + Neon)

Puts the DateMate backend on the internet for ₱0 using services that **don't ask for a credit card**. Once it's set up, **your PC can be off**. Your PC is needed only for setup: to push the code and load the places once.

| What | Where | Free limit |
|---|---|---|
| API + live updates (Laravel, Reverb, Caddy in one container) | [Render](https://render.com) free web service | 512 MB RAM, sleeps after 15 min without visits, 750 h/month |
| Database (Postgres + PostGIS) | [Neon](https://neon.com) free | 1 GB storage, 100 compute-hours/month, sleeps after 5 min idle |
| Profile pictures and place photos | [Backblaze B2](https://www.backblaze.com/cloud-storage) (or Supabase Storage) | 10 GB on B2 |
| Verification emails | [Brevo](https://www.brevo.com) | 300 emails/day |
| Street routes and directions | [OpenRouteService](https://openrouteservice.org) | 2,000 routes/day |
| Keeping it awake | [cron-job.org](https://cron-job.org) | free |

Not included: **Redis** (the database does its job), and a self-hosted routing server (OSRM), which needs more memory than any card-free host gives. OpenRouteService draws routes along real streets instead, with turn-by-turn steps. Maps (OpenFreeMap) and AI (Gemini/Groq) work the same as on your PC.

> This is fine for you and a few friends, not for a public launch. For a server that runs everything with no sleeping, including real road routing, see [DEPLOY.md](DEPLOY.md) (Oracle Cloud, free, but asks for a card to verify you).
>
> Free-tier limits change. These were checked in November 2026.

---

## 1. Put the code on GitHub

Create a **private** repository at https://github.com/new, then from PowerShell:
```
cd C:\dev\DateMate
git remote add origin https://github.com/YOU/DateMate.git
git push -u origin main
```
`.env` files are git-ignored, so your passwords are not uploaded.

## 2. Database: Neon

1. Sign up at https://neon.com (GitHub or Google sign-in works).
2. Create a project. Region: **AWS Asia Pacific (Singapore)**. Postgres 16 or newer.
3. Click **Connect**, turn **Connection pooling off**, and copy the connection string. It looks like:
   `postgresql://neondb_owner:xxxx@ep-xxxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`
4. Load the tables, interests and places **from your PC** (PostGIS is switched on by the first migration). Docker doesn't need to be running. In PowerShell, from `C:\dev\DateMate\api`:
   ```
   $env:DB_CONNECTION = 'pgsql'; $env:DB_URL = 'PASTE-THE-NEON-STRING-HERE'
   php artisan migrate --force
   php artisan db:seed --force
   php artisan places:import
   php artisan places:photos
   Remove-Item Env:DB_URL, Env:DB_CONNECTION
   ```
   `places:import` reads the file `places:extract` made (see CLAUDE.md "Loading places"). It takes several minutes over the internet. `places:photos` is optional. Close the window or run the last line afterwards, so later commands go back to your local database.

## 3. Picture storage: Backblaze B2

Render forgets every file when it restarts, so uploaded pictures go to S3-compatible storage.
1. Sign up at https://www.backblaze.com/sign-up/cloud-storage.
2. **Buckets → Create a Bucket**: a unique name (e.g. `datemate-pics-1234`), **Private**.
3. Note the bucket's **Endpoint**, e.g. `s3.us-west-004.backblazeb2.com`. The region is the middle part, `us-west-004`.
4. **Application Keys → Add a New Application Key**, with access to that bucket only, **Read and Write**. Copy the **keyID** and **applicationKey** (shown once).

<details><summary>Using Supabase Storage instead</summary>

Create a project at https://supabase.com, then **Storage → New bucket** (private). **Storage → Settings → S3 Connection** gives the endpoint (`https://PROJECT.supabase.co/storage/v1/s3`), the region and the access keys. A free Supabase project pauses after a week without use, and pictures don't load until you unpause it in the dashboard. That's why B2 is the first choice.
</details>

## 4. Email: Brevo

Render's free tier blocks email (SMTP) ports, so the server sends through Brevo's web API instead.
1. Sign up at https://www.brevo.com.
2. **Senders, domains & dedicated IPs → Senders → Add a sender**: your email address. Click the link Brevo emails you.
3. **SMTP & API → API Keys → Generate a new API key**. Copy it (it starts with `xkeysib-`).

## 5. Make the secret values

From `C:\dev\DateMate\api`:
```
php artisan key:generate --show
```
This prints `base64:...`, which becomes `APP_KEY`. You also need three random strings for `REVERB_APP_ID`, `REVERB_APP_KEY` and `REVERB_APP_SECRET`. Any letters and numbers work; this makes one:
```
-join ((48..57) + (97..122) | Get-Random -Count 20 | ForEach-Object { [char]$_ })
```
Write down `REVERB_APP_KEY`, because the app needs it (step 8).

## 6. The server: Render

1. Sign up at https://render.com with GitHub.
2. **New → Web Service** → pick your DateMate repository.
3. Settings:
   - **Language**: Docker
   - **Region**: Singapore
   - **Root Directory**: `api`
   - **Dockerfile Path**: `./Dockerfile.render`
   - **Instance Type**: **Free**
   - **Advanced → Health Check Path**: `/api/ping`
4. **Environment Variables → Add from .env**: paste [api/.env.render.example](api/.env.render.example) and fill in the blanks:
   - `APP_KEY`, `REVERB_APP_ID/KEY/SECRET`: from step 5
   - `APP_URL`: `https://YOUR-SERVICE.onrender.com` (the address Render shows at the top; fix it after the first deploy if needed)
   - `DB_URL`: the Neon string
   - `AWS_ACCESS_KEY_ID` = keyID, `AWS_SECRET_ACCESS_KEY` = applicationKey, `AWS_BUCKET`, `AWS_DEFAULT_REGION` = `us-west-004`, `AWS_ENDPOINT` = `https://s3.us-west-004.backblazeb2.com`
   - `MAIL_MAILER` = `brevo`, `BREVO_API_KEY` = the API key, `MAIL_FROM_ADDRESS` = the sender you verified
   - `ORS_API_KEY`: sign up at https://openrouteservice.org/dev/#/signup (no card), then **Dashboard → Tokens → Create token** (Standard). Without it, map routes are straight lines with estimated times.
   - Optional: `GEMINI_API_KEY`, `GROQ_API_KEY`, `GOOGLE_CLIENT_IDS`
5. **Deploy Web Service**. The first build takes about 5–10 minutes. Each start runs the migrations by itself.
6. Check it: open `https://YOUR-SERVICE.onrender.com/api/ping`. It should show `{"app":"datemate"}`.

## 7. Keep it awake: cron-job.org

A free Render service goes to sleep after 15 minutes without visits, and the next visit then waits about a minute.
1. Sign up at https://cron-job.org.
2. **Create cronjob**: URL `https://YOUR-SERVICE.onrender.com/api/ping`, every **10 minutes**.

The ping doesn't touch the database, so Neon still sleeps when nobody is using the app. This keeps you within its 100 compute-hours a month.

## 8. Point the app at it

- **An app you already have**: Server → Change → `https://YOUR-SERVICE.onrender.com` → Check & save. Live updates need the app's built-in `EXPO_PUBLIC_REVERB_KEY` to match `REVERB_APP_KEY`. If you made a new key in step 5, build a new APK.
- **A new APK**: in [mobile/eas.json](mobile/eas.json), set `EXPO_PUBLIC_API_URL` to `https://YOUR-SERVICE.onrender.com` and `EXPO_PUBLIC_REVERB_KEY` to your `REVERB_APP_KEY` in the `preview` profile, then build as in DEPLOY.md Part G (`npx eas-cli@latest build -p android --profile preview`).

---

## Updating

Push to GitHub (`git push`). Render rebuilds and restarts by itself, running new migrations on start. Environment changes in Render also restart the service.

## Troubleshooting

| Problem | Fix |
|---|---|
| Deploy fails | Render → your service → **Logs**. A database error at "migrate" usually means `DB_URL` is wrong or is the pooled string |
| 500 errors | **Logs** shows the error (`LOG_CHANNEL=stderr`). Don't turn on `APP_DEBUG` on a public server |
| First request takes a minute | It was asleep. Check the cron-job.org job is on and succeeding |
| No verification emails | `MAIL_MAILER` must be `brevo` with `BREVO_API_KEY` set, and `MAIL_FROM_ADDRESS` a verified Brevo sender. Look for "Unable to send" in the Logs. A new Brevo account may need its sending activated (Brevo emails you about it) |
| Pictures don't upload or show | Each start logs an uploads check near the top of the Logs: "Bucket OK", or the reason it failed (`SignatureDoesNotMatch` = wrong secret key or the master key, `NoSuchBucket` = wrong bucket name, quotes or spaces in a value). "Uploads disk: local" means `UPLOADS_DISK=s3` is missing |
| No live updates | The app's `EXPO_PUBLIC_REVERB_KEY` must equal `REVERB_APP_KEY`. The app should be using the `https://` address |
| Neon says compute limit reached | Something keeps the database awake all month. Make sure the keep-awake job pings `/api/ping`, not another page |
| Routes are straight lines | The Map tab says why under the map. In the Logs, search **`Routing`**: each start prints "Routing OK" or the reason (no `ORS_API_KEY`, key rejected, HTTP 429 = daily limit used up), and each failed route logs "OpenRouteService failed (…)". After a failure it retries after 5 minutes (15 for the daily limit). Routes already found are kept for a week |
| Out of memory in Logs | The free 512 MB is the limit. Lower `pm.max_children` in `api/docker/render/fpm-pool.conf` |

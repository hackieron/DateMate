# Your PC as a temporary DateMate server + building the APK

Free, no router or firewall changes, and nothing to sign up for on the server side. The trade-offs:
- **The app only works while your PC is on** and `start-server.ps1` is running.
- **The public address changes every time you restart it.** The app has a **Server** setting for exactly this, so you don't rebuild the APK.

For a permanent server that runs with your PC off, see DEPLOY-FREE.md (no card needed) or DEPLOY.md (Oracle Cloud).

---

## Part 1: Put the backend online

1. Start **Docker Desktop** and wait until it says it's running.
2. In PowerShell:
   ```
   cd C:\dev\DateMate
   powershell -ExecutionPolicy Bypass -File .\start-server.ps1
   ```
3. After about 30 seconds it prints something like:
   ```
   DateMate is online at:
   https://some-random-words.trycloudflare.com
   ```
   The address is also copied to your clipboard.
4. Check it from any browser, even on your phone's mobile data: open `https://THAT-ADDRESS/api/ping`. It should show `{"app":"datemate"}`.
5. **Leave the window open.** Press **Ctrl+C** in it to stop everything.

It also starts the **web app** at `http://localhost:8081` (or `http://127.0.0.1:8081`) in a minimized **DateMate web** window. It works on this PC only, not through the tunnel, and the first page load can take a while. Pass `-NoWeb` to skip it.

What it runs: Postgres, Redis and routing in Docker; the API, live updates and the background worker with PHP; and a Cloudflare quick tunnel (cloudflared is already installed). Error details are hidden from the public while it runs (`APP_DEBUG=false` for those processes only).

> If the preview servers in Claude Code are already running the API on 8000 or Reverb on 8080, stop them first, or the script's copies can't start.

## Part 2, option A: Build the APK on this PC

This starts the server and builds an APK whose default server is the new tunnel address:

```
powershell -ExecutionPolicy Bypass -File .\start-server.ps1 -BuildApk                    # x86_64 emulator
powershell -ExecutionPolicy Bypass -File .\start-server.ps1 -BuildApk -Arch arm64-v8a    # most Android phones
```

- The build runs in a **new PowerShell window**, so you can watch its progress. It stays open when the build ends. Keep the server window open too.
- Add `-Install` to install it with `adb` (connect only one emulator or phone).
- Needs the Android SDK, JDK 17, and ninja 1.12 or newer at `C:\dev\tools\ninja\ninja.exe` (or pass `-Ninja <path>`).
- The APK is saved as `mobile\android\app\build\outputs\apk\release\DateMate-<arch>.apk`. It's signed with the debug key, so use it for testing only. If an app signed with another key is installed, uninstall it first.
- A server address saved inside the app wins over the build's default. On the **Server** screen, choose the built-in address.
- The address changes on every restart. You don't need to rebuild; change it in the app.

## Part 2, option B: Build the APK in Expo's cloud (free)

You need a free Expo account: https://expo.dev/signup

1. Open `mobile/eas.json`. In the **`pc-server`** profile, `EXPO_PUBLIC_API_URL` is the address the app starts with. Put your current tunnel address there; it can be changed later inside the app anyway.
2. In PowerShell:
   ```
   cd C:\dev\DateMate\mobile
   npx eas-cli@latest login
   npx eas-cli@latest init
   npx eas-cli@latest build -p android --profile pc-server
   ```
   - `init` links the project to your Expo account (answer **Y**).
   - When the build asks about an **Android keystore**, answer **Y** to let Expo generate it.
   - The free queue takes about 10–30 minutes. You can close the window; the build continues online.
3. When it finishes you get a **link and a QR code**. Open the link on your Android phone and download the APK.
4. Install it. Android will ask to allow installing from your browser ("Install unknown apps"); allow it.
5. Send the same link to your partner so they can install it too.

## Part 3: Use it

1. Make sure `start-server.ps1` is running on your PC.
2. Open DateMate on the phone. If the address changed since the build:
   - **Welcome screen:** tap **Server: … · Change**, paste the new address, then **Check & save**.
   - **Already signed in:** the app shows **"Can't reach the server"** with the same box. Your account stays signed in.
3. Sign up with your real email (codes come through your Gmail setup), invite your partner, and plan a date.

Send your partner the new address each time you restart the server. Group chats are easiest.

## Notes and limits

- **This is the first real phone build.** Watch for problems with the map (pins, panning), "Near me" location, live updates and sign-in, and tell me what breaks.
- **Speed:** requests go phone → Cloudflare → your PC, so expect a little lag. Your PC's internet upload speed matters.
- **Sleep:** if your PC sleeps, the app goes offline. In Windows power settings, set sleep to **Never** while you're testing.
- **Test accounts:** `ana@` / `ben@datemate.test` with password `password` exist on your database, and anyone could sign in to them while the tunnel is up. That's harmless, but delete them if you like: `cd api; php artisan tinker`, then run `App\Models\User::where('email','like','%@datemate.test')->delete();`.
- **A stable address** needs either a domain added to Cloudflare (a named tunnel; domains cost a little) or the Oracle server in DEPLOY.md.

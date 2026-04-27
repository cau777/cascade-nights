# Cascade Nights

Cascade Nights is a personal PNW events aggregator for Vancouver, BC and Seattle, WA. It pulls a 14-day window of events from Ticketmaster and selected venue/listings pages, stores everything locally (IndexedDB), and supports semantic search plus tracked list/calendar views.

## Target Platform

Android only via Capacitor and sideloaded APK.

- Local browser dev is still supported with `npm run dev`.
- Production/deployment target is Android (`adb install`), not GitHub Pages.

## One-Time Android Setup

1. Install Android Studio (with bundled JDK 17) and accept SDK licenses.
2. Install Capacitor packages:
   ```bash
   npm install -D @capacitor/cli @capacitor/core @capacitor/android
   ```
3. Initialize/add Android shell in this repo:
   ```bash
   npx cap init "Cascade Nights" com.cau77.cascadenights --web-dir=dist
   npx cap add android
   ```
4. Create signing keystore (one time):
   ```bash
   keytool -genkey -v \
     -keystore ~/keys/pnw-events.keystore \
     -alias pnw-events \
     -keyalg RSA -keysize 2048 -validity 10000
   ```
5. Back up the keystore in at least two safe locations. Losing it means updates require uninstall/reinstall (data loss).
6. Enable USB debugging on the phone.

## Environment

Set `KEYSTORE_PASSWORD` in your shell profile or `.env.local` (gitignored):

```bash
export KEYSTORE_PASSWORD='your-keystore-password'
```

## Build and Install

```bash
npm run android:deploy
```

This runs:

1. `npm run android:sync` (web build + Capacitor sync)
2. `npm run android:prepare-sdk` (writes `android/local.properties` with detected SDK path)
3. `./gradlew assembleRelease` with signing params
4. `adb install -r` of the release APK

With a stable keystore, installs are in-place upgrades, so settings/events persist across updates.

## App Setup

1. Get an OpenAI API key at https://platform.openai.com/api-keys.
2. Get a Ticketmaster Discovery API key at https://developer.ticketmaster.com/.
3. Open Settings in the app.
4. Paste both keys, Save, and optionally Test.
5. Go to Discover and click Refresh.

## Debugging Source Runs

If Discover seems thin:

1. Open Stats.
2. Check source `HTTP`, `Bytes`, and `Raw → Filtered`.
3. Expand a source row for errors and extractor token counts.
4. If a source is consistently failing, disable it in Settings.

## License

MIT

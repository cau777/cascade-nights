# Capacitor Android Migration — Change Document

**Reads alongside:** `IMPLEMENTATION_PLAN.md`. This document describes the deltas; everything not mentioned here stays as planned.

**Why this change:** The original plan assumed a static PWA on GitHub Pages with public CORS proxies. In practice, most Vancouver and Seattle venue sites are SPA-rendered, returning empty HTML shells through any proxy. The browser security model fundamentally cannot solve this — only a native shell can. Rather than abandoning the SPA venues (which are the majority of the source list), we wrap the existing app as a Capacitor Android binary distributed as a sideloaded APK.

**Target:** single-user, single Android device running GrapheneOS, sideloaded via `adb install`. **Android-only.** No web build, no GitHub Pages, no Play Store, no iOS. No code-signing certificates beyond a self-generated keystore.

---

## Alternatives considered

For context — and so the agent doesn't second-guess the choice — these were the realistic options:

- **Capacitor (chosen).** Mature Android support, well-documented WebView lifecycle, plugin ecosystem covers hidden-WebView rendering. Time-to-working is roughly an evening.
- **Tauri 2.x mobile.** Same architectural shape, smaller binaries, Rust shell. Mobile support stabilized in 2024 but remains less mature than Capacitor's; fewer examples for hidden-WebView patterns. The strengths it adds (binary size, native sidecars, performance) don't apply to this project.
- **Custom thin Kotlin wrapper.** ~200 lines of Kotlin hosting a `WebView` + an `@JavascriptInterface` for SPA rendering. Cleaner conceptual fit than Capacitor for needs this narrow, but costs an extra day of Android learning curve for a personal tool. Defensible alternative if the agent already knows Android well.
- **Trusted Web Activity (TWA).** Rejected — a TWA is just a Chrome tab in an app icon, so it has the same CORS and SPA-rendering problems as the PWA. Doesn't solve anything.
- **PWA + backend rendering service.** Rejected — contradicts the "no server" constraint, costs ongoing money, and if we accepted a backend the entire architecture should be re-thought rather than patched.

Capacitor wins on **time-to-working** and **maturity**. The custom-Kotlin path is more elegant but expensive in learning curve; pick it only if Capacitor turns out to misbehave.

---

## Architectural changes

### 1. Add Capacitor as a native shell

The React + Vite + Mantine app stays exactly as planned. We add a `@capacitor/android` wrapper that compiles the same `dist/` output into a signed APK. **The web build is no longer a deployment target** — `npm run dev` still exists for local development against a browser, but there is no `npm run deploy:web`, no GitHub Pages workflow, no custom-domain config. The agent should remove all of those from the original plan.

### 2. Direct fetch — no CORS proxies

In a Capacitor Android app, `fetch()` runs through the Android WebView with the app's origin set to `capacitor://localhost`. External `fetch()` calls are not subject to CORS — Android handles them as native HTTP requests. **All venue and listings URLs can be fetched directly.**

`src/lib/proxy.ts` becomes a plain fetch module with no fallback chain and no platform detection:

```ts
export async function fetchPage(
  targetUrl: string,
  signal?: AbortSignal,
): Promise<{ body: string; status: number; bytes: number }> {
  const res = await fetch(targetUrl, {
    signal,
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PNWEventsBot/1.0)' },
  });
  const body = await res.text();
  return { body, status: res.status, bytes: body.length };
}
```

The `RefreshReport.proxyUsed` field becomes irrelevant — drop it from `SourceRunResult`. The Stats view loses the "Proxy" column and "proxy attempts" expansion (those were debugging affordances for proxy issues that no longer exist). Stats still tracks HTTP status, bytes returned, raw → filtered counts, and duration — those remain useful for debugging extraction issues.

### 3. Add an SPA render module

This is the new capability that makes most venues work. Capacitor lets us spawn a hidden WebView, navigate it to a URL, wait for the JS to render, and read back the post-render `outerHTML`. Try `@capacitor-community/headless-browser` first; if that doesn't fit, write a small custom plugin.

**Custom plugin path** (~100 lines of Kotlin + a TS wrapper):

1. Creates an `android.webkit.WebView` programmatically (not attached to the visible UI).
2. Loads the target URL.
3. Waits for `onPageFinished` plus a configurable settle delay (default 2000ms).
4. Calls `webView.evaluateJavascript("document.documentElement.outerHTML")`.
5. Returns the HTML string to JS.
6. Destroys the WebView.

A custom plugin is well-documented in Capacitor's docs; budget half a day if going this route.

**Source-level routing.** Add a new field to `SourceDef`:

```ts
export interface SourceDef {
  // ...existing fields
  renderMode: 'static' | 'spa';  // default 'static'
  settleMs?: number;             // SPA only; default 2000
}
```

The refresh pipeline branches per source:

- `renderMode: 'static'` → `fetchPage()` with the simple direct fetch above.
- `renderMode: 'spa'` → call the render module, get post-render HTML, then continue to the Gemini extractor as normal.

After the first successful run, audit the Stats view: any source with `rawBytes < 5000` is likely SPA-rendered. Flip those to `renderMode: 'spa'` and re-test. Most should produce events; any that still fail likely have aggressive bot detection and should be left disabled.

### 4. Storage stays the same

Capacitor's Android WebView supports `localStorage` and IndexedDB the same as a real browser, so Dexie and the existing settings store work without modification. The data lives in the app's private sandbox, persists across app updates (when signed with the same keystore), and is wiped on app uninstall.

**Optional:** move API keys to `@capacitor/preferences` with the secure-storage flag, which puts them in Android's encrypted shared preferences. For a personal tool on GrapheneOS this is overkill; `localStorage` is fine. Mention only if the agent prefers it.

### 5. Don't be tempted to write per-venue parsers

Now that CORS is gone, you *could* write deterministic per-venue HTML parsers using `DOMParser` + `querySelector` instead of sending every HTML page through Gemini. **Don't.** Gemini extraction costs ~$0.001 per refresh in total, handles redesigns gracefully, and avoids 16 separate parser maintenance burdens. Stick with the original plan's Gemini-extraction approach for all HTML sources.

---

## What does NOT change

For clarity:

- React + Vite + Mantine v9 + Dexie + react-query stack.
- All four views: Discover, Tracked, Stats, Settings.
- The data model — except the new `renderMode` field on `SourceDef` and the dropped `proxyUsed`/`proxyAttempts` fields on `SourceRunResult`.
- Gemini integration: same models (`gemini-2.5-flash`, `gemini-embedding-001`), same JSON-mode extraction, same 768-dim embeddings, same prompts.
- Ticketmaster integration: same endpoint, same key in Settings.
- Two API keys in Settings (Gemini + Ticketmaster). Still no bundled keys — even though a sideloaded APK is private, treat keys as user-supplied for hygiene.
- Dedupe, normalization, search, calendar view, all UI behavior.
- The 14-day window, manual refresh button, no notifications.

---

## What to delete from the original plan

The following sections of `IMPLEMENTATION_PLAN.md` are no longer relevant:

- **§6 (CORS proxy strategy)** — entire section. Replaced by the trivial direct fetch in §2 above.
- **§13.3 + §13.4 (GitHub Pages default URL setup, custom domain setup)** — entire subsections. Replaced by §"New build & install pipeline" below.
- **§0.4 (custom domain decision)** in Step 0 — irrelevant, delete.
- **§13.1 (Vite base path env-var dance)** — collapsed: `base: '/'` always, since Capacitor wants assets at the app root.
- **The "JS-rendered SPA pages" gotcha (§15.5)** — solved by the SPA render module.
- **The PWA install flow** (mentions of "installs to home screen on iOS and Android") in acceptance criteria §16 — replaced by APK install criteria below.
- **The README's "Custom domain (optional)" subsection (§17.3)** — replaced by sideload instructions.

The following items become **simpler**:

- The "validate each venue, mark broken ones disabled" exercise from Phase 5. With direct fetch + SPA rendering, far fewer venues will be broken. Most failures will be real (genuine site outages, malformed HTML defeating the extractor) rather than CORS or proxy artifacts.
- The Stats view loses the proxy-related columns and gains clarity. HTTP status, bytes, and raw → filtered counts are now the meaningful debugging signals.

---

## New build & install pipeline

This replaces the entire deployment chapter of the original plan.

### One-time setup (developer machine)

The README needs to walk the user through this clearly — the original plan's user has only done web work before.

1. Install Android Studio with the bundled JDK 17. Accept SDK licenses on first launch. (Android Studio is the path of least resistance for SDK + emulator + `ANDROID_HOME` setup; command-line tools alone work but are fiddlier.)
2. Install the Capacitor CLI and Android packages:
   ```bash
   npm install -D @capacitor/cli @capacitor/core @capacitor/android
   ```
3. Initialize Capacitor in the existing repo:
   ```bash
   npx cap init "<app name>" com.<user>.<repo> --web-dir=dist
   npx cap add android
   ```
   This creates the `android/` folder. **Commit it** — the native project is part of the repo.
4. Generate a signing keystore (one-time, never regenerated):
   ```bash
   keytool -genkey -v \
     -keystore ~/keys/pnw-events.keystore \
     -alias pnw-events \
     -keyalg RSA -keysize 2048 -validity 10000
   ```
   Set a password. **Back up this file to at least two locations** — a password manager attachment, an encrypted cloud drive, an external drive. Losing it means future updates would require uninstall + reinstall, losing all local data (tracked events, API keys, refresh history).
5. On the GrapheneOS phone: Settings → About phone → tap Build number 7×; then Settings → System → Developer options → enable USB debugging (or Wireless debugging for cable-free flow).

### Per-build commands

Add to `package.json`:

```json
{
  "scripts": {
    "build": "vite build",
    "android:sync": "vite build && cap sync android",
    "android:build": "npm run android:sync && cd android && ./gradlew assembleRelease -Pandroid.injected.signing.store.file=$HOME/keys/pnw-events.keystore -Pandroid.injected.signing.store.password=$KEYSTORE_PASSWORD -Pandroid.injected.signing.key.alias=pnw-events -Pandroid.injected.signing.key.password=$KEYSTORE_PASSWORD",
    "android:install": "adb install -r android/app/build/outputs/apk/release/app-release.apk",
    "android:deploy": "npm run android:build && npm run android:install"
  }
}
```

`KEYSTORE_PASSWORD` lives in a gitignored `.env.local` or the shell profile. The README documents this.

The full cycle from change to phone:

```bash
# Edit code, commit if you want
npm run android:deploy
```

~60-90 seconds with warm Gradle caches. First build is 3-5 minutes.

Because every build uses the same keystore, the APK is treated as an in-place upgrade by Android — IndexedDB events, tracked events, settings, and API keys all persist across versions.

### Update-availability ping (optional, recommended)

Without an automatic update mechanism, you may forget the app is out of date. Solve it with ~30 lines:

1. GitHub Actions workflow on push to `main` writes the short SHA to `version.json` somewhere static (a Gist, a separate repo, anywhere fetchable over HTTPS).
2. App on launch fetches that file and compares to a build-time-injected `__BUILD_SHA__` constant.
3. If they differ, show a Mantine notification: "New version available — run `npm run android:deploy` from your laptop."

Skip if you want; manual is fine for a personal tool.

---

## Build phase changes

Adjust the original phase plan as follows:

**Phase 1 (Skeleton)** — add the Capacitor init and keystore generation steps at the end. Verify the empty-shell app builds and installs to the phone via `npm run android:deploy`. Don't bother with the SPA render module yet.

**Phase 2 (Ticketmaster only)** — unchanged. Verify Ticketmaster works against the Android target.

**Phase 3 (Tracking + calendar)** — unchanged.

**Phase 4 (Semantic search)** — unchanged.

**Phase 5 (HTML sources)** — split into two sub-phases:
- **5a (Static venues, direct fetch).** Implement the simple `fetchPage()` module. Validate every venue with `renderMode: 'static'`. Many venues that would have failed via PWA proxies should now succeed because we're fetching directly without CORS or proxy intermediaries.
- **5b (SPA venues, render module).** Implement the SPA render module. Flip the still-failing venues to `renderMode: 'spa'`. Validate via the Stats view — successful renders should produce `rawBytes` of 50-500 KB and meaningful event extraction.

**Phase 6 (Polish)** — add: update-availability ping (optional), README documenting the keystore + adb workflow, optional `@capacitor/preferences` migration for keys. Keep the keystore backup instruction prominent in the README.

---

## Risks and what to watch for

**Bot detection on SPA venues.** A handful of venue sites use Cloudflare's Bot Fight Mode or similar. The render module uses a real Android WebView, which fingerprints as Chrome Mobile and usually passes — but not always. If a venue blocks the WebView, the failure looks like an empty render or a CAPTCHA page in the returned HTML. Stats view's `rawBytes` and a quick spot-check of the body reveal this. There is no clean fix; flag and disable.

**Keystore loss.** If the keystore file is lost, you cannot ship updates to the existing install. The user would need to uninstall (losing IndexedDB data) and reinstall with a new keystore. This is the one truly painful failure mode — back it up redundantly.

**Vite base path.** Capacitor expects `dist/` to load from the app's root, so `vite.config.ts` must use `base: '/'`. Since there's no web target anymore, this is just the constant — no env-var branching needed.

**Android System WebView version.** GrapheneOS ships Vanadium for browsing, but the system WebView used by Capacitor apps is a separate component. Confirm it's a recent version (Settings → Apps → Show system → "Android System WebView" or "Vanadium WebView" depending on GrapheneOS config). Old WebViews break modern JS bundles silently.

**Capacitor version drift.** Capacitor releases major versions roughly yearly. When upgrading, read the migration notes — Android plugin APIs occasionally change. Pin `@capacitor/*` versions in `package.json` and only bump deliberately.

---

## Acceptance criteria delta

Replace the relevant items in the original §16:

- The Android APK installs cleanly on a GrapheneOS device via `adb install -r`.
- After installing a new build with the same keystore, all previously tracked events and saved API keys are preserved.
- A refresh on the Android build produces meaningful results from at least 80% of the venue sources, including SPA-rendered venues.
- The Stats view shows HTTP status, byte count, raw → filtered event count, and duration per source. (No proxy column.)
- The full cycle `npm run android:deploy` completes in under 2 minutes once Gradle caches are warm.


# Vancouver + Seattle Events Aggregator — Implementation Plan

**Audience:** a coding agent that will execute this end to end.
**Target user:** single user (the project owner), single device.
**Hosting:** GitHub Pages (static), optionally on a custom subdomain.
**Storage:** browser only (localStorage + IndexedDB).
**External services:** Google Gemini API + Ticketmaster Discovery API (both keys user-supplied, both stored in browser only) + public CORS proxies (no key).

Read the entire document before writing code. The "Hard requirements & gotchas" section captures things that will silently break the app if violated.

---

## 0. Repo name suggestions

Pick one before starting; the chosen name affects the Vite `base` path, the manifest, and a few README strings. Tying together Vancouver and Seattle through Cascadia / the Cascade range / the broader PNW region:

**Cascade-themed:**
- `cascadia-events`
- `cascade-nights`
- `cascadelist`
- `bivouac` — a small temporary camp; vaguely outdoorsy and short.

**Geographic / regional:**
- `salish-events` — the Salish Sea connects the two cities.
- `i5-events` — the highway literally connecting them; cheeky but memorable.
- `pnw-events`
- `puget-howe` — Puget Sound (Seattle) + Howe Sound (Vancouver). Obscure but unique.

**Chosen name:** `cascade-nights`. The plan below uses `<repo-name>` as a placeholder; substitute the chosen name in `vite.config.ts`'s `base` and the manifest's `name` / `short_name`.

---

## Step 0 — Pre-build setup (do these before handing off to the agent)

These are the manual steps **you** need to complete. None of them require code. Total time: ~15 minutes.

### 0.1 Get a Google Gemini API key

1. Go to https://aistudio.google.com/apikey.
2. Sign in with a Google account.
3. Click **Create API key**. If prompted, create or select a Google Cloud project (a default one is fine).
4. Copy the key. It looks like `AIzaSy...` (~40 chars).
5. Save it somewhere safe; you'll paste it into the app's Settings page after first deploy.

The free tier on Gemini API is generous and the app's usage is tiny (well under a cent per refresh). No billing setup required for personal use.

### 0.2 Get a Ticketmaster Discovery API key

1. Go to https://developer.ticketmaster.com/.
2. Click **Sign Up** (top right) and create an account.
3. After signing in, the portal automatically creates a default app with a **Consumer Key**. Find it under **My Apps** or the dashboard.
4. Copy the Consumer Key. This is your API key.
5. Default quota: 5000 calls/day, 5/sec. Plenty for personal use (the app makes 2 calls per refresh).

### 0.3 Pick a repo name

Choose one from §0 above. Create an **empty** GitHub repo with that name (no README, no .gitignore — the agent will commit those). Note whether you want it public or private; GitHub Pages works on free accounts for public repos, and on Pro accounts for private repos.

### 0.4 (Optional) Decide on a custom domain

If you want to host at e.g. `events.mydomain.com` instead of `<user>.github.io/<repo>/`:

1. Make sure you own the parent domain (`mydomain.com`) and have access to its DNS settings (Cloudflare, Namecheap, Google Domains, Route 53, etc.).
2. Decide on the subdomain (`events`, `shows`, `pnw`, etc.).
3. You don't need to configure DNS yet — §13 of this plan covers the exact records to add. But picking the subdomain now means the agent can put it in the `CNAME` file from the start.

Decision matrix:
- **No custom domain (GH Pages default URL):** simpler. The app is at `https://<user>.github.io/<repo>/` and Vite's `base` must be `/<repo>/`.
- **Custom domain (e.g. `events.mydomain.com`):** the app is served at the domain root. Vite's `base` is `/`. You'll add a `CNAME` file and DNS records.

If undecided, the agent should default to **no custom domain** — switching later is straightforward (one DNS change + one Vite config change + one redeploy).
Decision: The custom domain will be added later

### 0.5 Deliver to the agent

Hand the agent:
- This entire plan.
- The chosen repo name.
- The empty GitHub repo URL.
- The custom-domain decision (and the domain itself if applicable).
- **Do not** hand over the API keys. The agent will provide instructions for you to paste them into the deployed app's Settings page.

---

## 1. Scope summary

A PWA that aggregates events for the **next 14 days** in **Vancouver, BC** and **Seattle, WA** from Ticketmaster's API and a curated set of venue + listings websites. Events are stored locally, searched semantically with Gemini embeddings, and the user can "track" events into a list/calendar view.

There are four top-level views (tabs): **Discover**, **Tracked**, **Stats**, **Settings**. Refresh is manual via a button. No notifications, no auth, no backend, no database server.

---

## 2. Tech stack (locked)

- **Build:** Vite + React 18 + TypeScript.
- **UI library:** [Mantine v9](https://mantine.dev) — `@mantine/core`, `@mantine/hooks`, `@mantine/dates`, `@mantine/notifications`, `@mantine/schedule`. Dark theme is the default.
- **Calendar view:** `@mantine/schedule`'s `MonthView` for desktop and `MobileMonthView` for narrow viewports (new in v9, ships with event-overflow handling and an event-detail panel — exactly what we need).
- **Date library:** `dayjs` (Mantine peer dep) + `dayjs/plugin/timezone` + `dayjs/plugin/utc` + `dayjs/plugin/customParseFormat`.
- **State:** `@tanstack/react-query` v5 for the refresh lifecycle (per-source loading/error state, retries, caching). Local UI state with React's built-ins.
- **Local storage:**
    - `localStorage` for: API key, settings (enabled cities, enabled sources, last-refresh timestamp, theme).
    - **Dexie** (IndexedDB wrapper) for: events, embeddings, tracked-event ids.
- **HTTP:** native `fetch`. No axios.
- **Routing:** none. Use Mantine `Tabs` for the three views.
- **PWA:** `vite-plugin-pwa` with `registerType: 'autoUpdate'`, manifest with both cities in description, icons at 192/512.
- **Linting/formatting:** `eslint` + `prettier` with TypeScript strict mode on.
- **Deployment:** GitHub Actions workflow that builds on push to `main` and deploys `dist/` to GitHub Pages.

**Do not introduce:** Tailwind, shadcn, Redux, Zustand, axios, react-router, a backend framework, any auth library, any "headless CMS." If you think you need one, re-read the brief.

---

## 3. Repository layout

```
/
├── .github/workflows/deploy.yml
├── public/
│   ├── icons/icon-192.png
│   ├── icons/icon-512.png
│   ├── CNAME                          # only if using a custom domain (§13)
│   └── manifest.webmanifest          # generated by vite-plugin-pwa
├── src/
│   ├── main.tsx
│   ├── App.tsx                        # Tabs: Discover / Tracked / Stats / Settings
│   ├── theme.ts                       # Mantine theme override (dark)
│   ├── config/
│   │   ├── sources.ts                 # ALL source definitions live here
│   │   └── constants.ts               # window length, cache keys, city centers
│   ├── lib/
│   │   ├── db.ts                      # Dexie schema + helpers
│   │   ├── settings.ts                # localStorage-backed settings store
│   │   ├── proxy.ts                   # CORS-proxy fallback chain
│   │   ├── gemini.ts                  # Gemini extract + embed clients
│   │   ├── ticketmaster.ts            # Ticketmaster Discovery API client
│   │   ├── extractor.ts               # HTML -> Event[] via Gemini
│   │   ├── normalize.ts               # raw events -> canonical Event
│   │   ├── dedupe.ts                  # fuzzy merge across sources
│   │   ├── search.ts                  # cosine similarity / hybrid search
│   │   └── refresh.ts                 # orchestrator for the refresh button
│   ├── components/
│   │   ├── EventCard.tsx
│   │   ├── EventList.tsx
│   │   ├── SearchBar.tsx
│   │   ├── SourceToggle.tsx
│   │   ├── RefreshButton.tsx
│   │   ├── ApiKeyField.tsx
│   │   └── TrackedCalendar.tsx
│   ├── views/
│   │   ├── DiscoverView.tsx
│   │   ├── TrackedView.tsx
│   │   ├── StatsView.tsx
│   │   └── SettingsView.tsx
│   └── types.ts                       # Event, Source, Settings, RefreshReport, etc.
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts                     # base: '/<repo-name>/' OR '/' for custom domain
└── README.md
```

---

## 4. Data model

```ts
// src/types.ts

export type City = 'vancouver' | 'seattle';

export type SourceKind = 'ticketmaster' | 'venue_html' | 'listing_html';

export interface SourceDef {
  id: string;                // stable, e.g. "vancouver_commodore"
  city: City;
  name: string;              // "Commodore Ballroom"
  kind: SourceKind;
  url: string;               // human URL or API base
  enabledByDefault: boolean;
}

export interface RawEvent {
  sourceId: string;
  title: string;
  startUtc: string;          // ISO 8601, always UTC
  endUtc?: string;
  venue: string;
  city: City;
  url?: string;
  description?: string;
  price?: string;            // free-form; no currency math
  genre?: string;
  imageUrl?: string;
}

export interface Event extends RawEvent {
  id: string;                // stable hash of (city, dateLocalYMD, normTitle, normVenue)
  sources: string[];         // sourceIds that contributed, after dedup
  embedding?: number[];      // populated lazily; 768-dim (Matryoshka truncated)
  embeddedAt?: number;       // epoch ms
}

export interface Settings {
  geminiApiKey: string;          // empty string until user sets it
  ticketmasterApiKey: string;    // empty string until user sets it
  enabledCities: City[];         // default ['vancouver', 'seattle']
  enabledSourceIds: string[];
  lastRefreshAt: number | null;
}

export interface TrackedRecord {
  eventId: string;
  trackedAt: number;
}

/** Per-source result for one refresh run. Used by the Stats view. */
export interface SourceRunResult {
  sourceId: string;
  sourceName: string;
  city: City;
  kind: SourceKind;
  url: string;                   // the URL that was actually fetched
  proxyUsed?: string;            // null for ticketmaster (direct), otherwise the proxy host
  startedAt: number;             // epoch ms
  durationMs: number;
  httpStatus?: number;           // status of the (eventually successful) response, if any
  proxyAttempts?: Array<{ proxy: string; status?: number; error?: string; durationMs: number }>;
  rawBytes?: number;             // size of the body returned (post-proxy, pre-extraction)
  rawEvents?: number;            // number of events the source/extractor produced
  filteredEvents?: number;       // events after the 14-day window filter
  extractorTokensIn?: number;    // for HTML sources, what we sent Gemini (approx)
  extractorTokensOut?: number;
  ok: boolean;
  errorStage?: 'fetch' | 'extract' | 'normalize';
  errorMessage?: string;         // human-readable; never includes API keys
}

/** A complete refresh run report; persisted in IndexedDB so Stats survives reload. */
export interface RefreshReport {
  id: string;                    // ISO timestamp of run start
  startedAt: number;
  finishedAt: number;
  durationMs: number;
  sources: SourceRunResult[];
  totals: {
    sourcesAttempted: number;
    sourcesOk: number;
    rawEvents: number;
    afterDedupe: number;
    inserted: number;
    updated: number;
    deleted: number;
    embeddedNew: number;
  };
}
```

**Dexie schema (version 1):**

```ts
db.version(1).stores({
  events:  'id, city, startUtc, *sources',
  tracked: 'eventId, trackedAt',
  reports: 'id, startedAt',     // RefreshReport history; keep last 10 (see §11.4)
});
```

`embedding` is a plain field on the `events` row (not indexed). Vectors are small enough (768 floats × ~4KB each); a 14-day window across both cities will sit comfortably under 5 MB of IndexedDB even with a few hundred events. `RefreshReport` rows are tiny (~5–20 KB each) so capping at 10 keeps total overhead under 200 KB.

---

## 5. Sources (full list)

All sources are defined in `src/config/sources.ts` as a `SourceDef[]`. The Settings view reads this list and lets the user toggle each on/off. **All on by default** unless noted.

### Ticketmaster (CORS-friendly, no proxy)

| id | city | name |
|----|------|------|
| `vancouver_ticketmaster` | vancouver | Ticketmaster Discovery (Vancouver) |
| `seattle_ticketmaster` | seattle | Ticketmaster Discovery (Seattle) |

Both hit `https://app.ticketmaster.com/discovery/v2/events.json` with `latlong`, `radius=25`, `unit=miles`, `startDateTime`, `endDateTime`, `size=200`, `sort=date,asc`. Ticketmaster's API explicitly supports CORS (`Access-Control-Allow-Origin: *`), so no proxy is needed.

The Ticketmaster API key is **separate from Gemini** and is stored in Settings as `ticketmasterApiKey` (see §4 / §12). If the field is empty, Ticketmaster sources are skipped at refresh time and the Stats view shows them as `error: "no Ticketmaster API key set"` so the user knows what to do.

**Do not bundle a key in the source code.** Bundling is convenient for one user but it leaks the key publicly via the GH Pages JS bundle, exposing it to abuse and quota theft. Two keys is a one-time cost; key leakage is permanent.

City centers:
- Vancouver: `49.2827, -123.1207`
- Seattle: `47.6062, -122.3321`

### Vancouver venues (`kind: 'venue_html'`)

| id | name | url |
|----|------|-----|
| `vancouver_commodore` | Commodore Ballroom | `https://www.commodoreballroom.com/shows` |
| `vancouver_rickshaw` | Rickshaw Theatre | `https://rickshawtheatre.com/events/` |
| `vancouver_fox_cabaret` | Fox Cabaret | `https://www.foxcabaret.com/calendar` |
| `vancouver_vogue` | Vogue Theatre | `https://voguetheatre.com/events/` |
| `vancouver_orpheum` | Orpheum Theatre | `https://vancouvercivictheatres.com/venues/orpheum/events/` |
| `vancouver_qet` | Queen Elizabeth Theatre | `https://vancouvercivictheatres.com/venues/queen-elizabeth-theatre/events/` |
| `vancouver_biltmore` | Biltmore Cabaret | `https://www.biltmorecabaret.com/events/` |
| `vancouver_hollywood` | Hollywood Theatre | `https://hollywoodtheatre.ca/upcoming-events/` |

### Seattle venues (`kind: 'venue_html'`)

| id | name | url |
|----|------|-----|
| `seattle_showbox` | The Showbox | `https://www.showboxpresents.com/shows` |
| `seattle_neumos` | Neumos | `https://www.neumos.com/events` |
| `seattle_crocodile` | The Crocodile | `https://www.thecrocodile.com/events` |
| `seattle_paramount` | Paramount Theatre | `https://www.stgpresents.org/paramount` |
| `seattle_moore` | Moore Theatre | `https://www.stgpresents.org/moore` |
| `seattle_neptune` | Neptune Theatre | `https://www.stgpresents.org/neptune` |
| `seattle_tractor` | Tractor Tavern | `https://tractortavern.com/calendar` |
| `seattle_chop_suey` | Chop Suey | `https://www.chopsuey.com/calendar` |

### Listings sites (`kind: 'listing_html'`)

| id | city | name | url |
|----|------|------|-----|
| `vancouver_georgia_straight` | vancouver | Georgia Straight events | `https://www.straight.com/listings` |
| `vancouver_daily_hive` | vancouver | Daily Hive Vancouver | `https://dailyhive.com/vancouver/events` |
| `vancouver_destination_van` | vancouver | Destination Vancouver | `https://www.destinationvancouver.com/events/` |
| `seattle_the_stranger` | seattle | The Stranger calendar | `https://www.thestranger.com/events` |
| `seattle_do206` | seattle | Do206 | `https://do206.com/events` |
| `seattle_visit_seattle` | seattle | Visit Seattle | `https://visitseattle.org/events/` |

**Important:** before final shipping, verify each URL still resolves and that the page contains a list of events with dates visible on the initial render (i.e. not loaded purely via JS post-render). If a page is JS-rendered (no SSR), the proxy will return a near-empty HTML shell and Gemini will produce nothing useful. For any such site, mark it `enabledByDefault: false` in the source definition and add a comment. Do not silently retry; surface "0 events extracted" status to the user.

---

## 6. CORS proxy strategy

Public CORS proxies are the load-bearing piece of this app for everything except Ticketmaster. They rate-limit and occasionally go down, so we use a **fallback chain**.

```ts
// src/lib/proxy.ts

const PROXIES = [
  (u: string) => `https://corsproxy.io/?url=${encodeURIComponent(u)}`,
  (u: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  (u: string) => `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(u)}`,
  (u: string) => `https://proxy.cors.sh/${u}`,
];

export async function fetchViaProxy(targetUrl: string, signal?: AbortSignal): Promise<string> {
  let lastErr: unknown;
  for (const wrap of PROXIES) {
    try {
      const res = await fetch(wrap(targetUrl), { signal });
      if (!res.ok) { lastErr = new Error(`HTTP ${res.status}`); continue; }
      const text = await res.text();
      if (!text || text.length < 200) { lastErr = new Error('empty body'); continue; }
      return text;
    } catch (e) { lastErr = e; }
  }
  throw new Error(`All proxies failed: ${String(lastErr)}`);
}
```

Notes:
- `corsproxy.io` returns the raw body (no JSON wrapper), so the call is a plain `text()`.
- `allorigins.win/raw` likewise returns the raw body. (Their `/get` endpoint wraps in JSON; do not use it.)
- `codetabs` is the third because it's slower but historically uptime-reliable.
- `proxy.cors.sh` is last because it occasionally requires a key for some sites.
- Do not cache proxy responses in HTTP terms — we cache parsed events in IndexedDB instead.

---

## 7. Refresh pipeline

Triggered by the Refresh button (visible on Discover, Tracked, and Stats views, hidden on Settings). High-level flow:

```
0. Allocate a fresh RefreshReport (in memory).
1. Load enabled sources from settings.
2. For each enabled source, in parallel (with concurrency cap of 4):
     a. Record SourceRunResult.startedAt.
     b. Fetch raw payload (Ticketmaster: direct JSON; HTML sources: via proxy chain).
        - For HTML sources, record proxyAttempts: each {proxy, status, error?, durationMs}.
        - Record final httpStatus, proxyUsed, rawBytes.
     c. Convert to RawEvent[]:
        - Ticketmaster: deterministic mapping from JSON.
        - HTML: pass to Gemini extractor with strict JSON schema.
        - Record extractorTokensIn / extractorTokensOut (approximate, see §8).
     d. Filter to [today, today+14d] window. Record rawEvents and filteredEvents.
     e. Mark SourceRunResult.ok = true; write durationMs.
   On any error, record errorStage + errorMessage and mark ok = false. Continue to next source.
3. Merge all RawEvent[] into a single array.
4. Normalize titles, venues, dates -> canonical Event entries.
5. Dedupe (see §9). Track totals.afterDedupe.
6. Diff against existing Dexie events:
     - Insert new events (no embedding yet). totals.inserted++.
     - Update events whose title/time/venue changed. totals.updated++.
     - Delete events that are now outside the window OR were previously contributed only by
       sources that no longer return them. totals.deleted++.
7. For events lacking `embedding` OR with stale embeddings (title/desc changed), batch-embed
    via Gemini (batch of up to 100 per call). Persist. totals.embeddedNew++ for each.
8. Finalize RefreshReport: write finishedAt, durationMs, totals.
9. Persist RefreshReport to Dexie reports table. Trim to last 10.
10. Update settings.lastRefreshAt.
```

Concurrency: use a simple `pLimit(4)` pattern; do not pull in `p-limit` unless you want to. A 10-line semaphore is fine.

`react-query`: model the refresh as a single mutation that orchestrates everything internally. The mutation returns the final `RefreshReport`. Live per-source progress (for the Refresh drawer in the header) flows through a `useReducer` inside `RefreshButton` driven by callbacks fired from `refresh.ts`. Do not put per-source status in IndexedDB during the run; only persist final results via the `RefreshReport` at the end.

**Stats view reads from the `reports` table**, not from in-memory state — this means the Stats view works after a page reload, and the user can browse the last few runs to compare.

---

## 8. Gemini integration

**Models (verified April 2026):**
- Extraction: `gemini-2.5-flash` — stable, GA, supports JSON-mode output via `responseMimeType: 'application/json'` and `responseSchema`. (Older `gemini-2.0-flash` is being shut down; do not use.)
- Embeddings: `gemini-embedding-001` — stable, GA, 3072-dim default. Use Matryoshka truncation to **768 dims** to keep IndexedDB usage low. (`text-embedding-004` is shut down.)

**Endpoints (REST, single API key in query string):**
- `POST https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={KEY}`
- `POST https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key={KEY}`
- For embedding batches: `:batchEmbedContents` (same model).

**Extraction prompt** (system instruction + user content = the HTML):

```
You are extracting upcoming events from the HTML of a venue or listings page.
Return ONLY a JSON array matching the provided schema. No prose, no fences.

Rules:
- Only include events whose start datetime is between {todayIso} and {plus14Iso}.
- If start time is missing, use 20:00 local time.
- The page's local timezone is {tz}. Convert all times to UTC ISO 8601.
- Skip events with no title or no parseable date.
- venue: use the venue name from the page; if not present, fall back to "{defaultVenue}".
- url: prefer a direct event-detail URL from the page; fall back to the page URL.
- description: <= 280 chars, plain text, no HTML.
- genre: best guess from text ("rock", "indie", "comedy", "theatre", etc.) or "" if unsure.
- price: free-form text exactly as it appears, or "" if not stated.
```

**Response schema** (passed in `generationConfig.responseSchema`):

```json
{
  "type": "ARRAY",
  "items": {
    "type": "OBJECT",
    "properties": {
      "title":       { "type": "STRING" },
      "startUtc":    { "type": "STRING" },
      "endUtc":      { "type": "STRING" },
      "venue":       { "type": "STRING" },
      "url":         { "type": "STRING" },
      "description": { "type": "STRING" },
      "price":       { "type": "STRING" },
      "genre":       { "type": "STRING" },
      "imageUrl":    { "type": "STRING" }
    },
    "required": ["title", "startUtc", "venue"]
  }
}
```

**HTML pre-processing before sending to Gemini:**
1. Strip `<script>`, `<style>`, `<svg>`, `<noscript>` blocks entirely.
2. Strip all attributes except `href`, `datetime`, `src`, `alt`, `class` (class can hint at semantics).
3. Collapse whitespace.
4. Truncate to 80 KB. If a page is much larger, prefer the body-text segment that contains the most date-like substrings (regex match `\b(Jan|Feb|...)\b` and `\b\d{4}-\d{2}-\d{2}\b`); slice ±10 KB around the densest cluster.

This typically cuts a 200 KB raw HTML to 20–40 KB and dramatically reduces extraction cost without losing info.

**Embedding text format:**
```
{title} — {venue}, {city}. {description?} Genre: {genre?}.
```
Pass `taskType: 'RETRIEVAL_DOCUMENT'` for events and `taskType: 'RETRIEVAL_QUERY'` for the user's search query (Gemini uses these to pick optimal sub-spaces). Set `outputDimensionality: 768`.

**Batching:** `batchEmbedContents` accepts up to 100 contents per call. Batch new/changed events into chunks of 100.

**Error handling:**
- 401/403: API key missing or invalid → set a clear error state on the Settings page.
- 429: back off 2s, 4s, 8s; if still failing, surface "rate limited, try again later."
- 5xx: same backoff.
- Malformed JSON from extractor: log, skip that source for this refresh (record on the `SourceRunResult` as `errorStage: 'extract', errorMessage: 'extraction failed'`).

**Cost estimate for context (informational, not user-facing):** With ~16 HTML sources × ~30 KB each × ~10K input tokens = 160K input tokens per refresh, plus ~5K output tokens. At Gemini 2.5 Flash standard pricing this is well under a cent per refresh. Embeddings on a few hundred events truncated to 768 dims is negligible.

---

## 9. Normalization & dedupe

A given concert may appear on Ticketmaster, the venue's site, and Georgia Straight with slightly different titles. We want one merged `Event` showing all source URLs.

**Normalization (applied before dedupe):**
- `dateLocalYMD`: convert `startUtc` to America/Vancouver (Vancouver events) or America/Los_Angeles (Seattle events) and take the YYYY-MM-DD.
- `normTitle`: lowercase; strip leading/trailing artist prefixes like "live:", "presents", "an evening with"; remove `feat. …`, `with support from …`, anything in parens after the headliner; collapse whitespace.
- `normVenue`: lowercase; strip "the ", " theatre", " ballroom", " cabaret"; collapse whitespace.

**Dedupe key (primary):** `${city}|${dateLocalYMD}|${normVenue}|${normTitle.slice(0, 30)}`.

**Fallback fuzzy match:** if primary keys don't match, group by `${city}|${dateLocalYMD}|${normVenue}` and within each group merge any pairs whose `normTitle` Levenshtein ratio > 0.85. Use a tiny inline implementation — do not pull in `fast-levenshtein` for one function.

**Merge semantics:**
- `id`: stable hash of the dedupe key (e.g. SHA-256 base64-truncated to 16 chars). Stable id is critical — `tracked` rows reference it.
- `sources`: union of contributing source ids.
- For other fields, prefer the value from the highest-priority source: Ticketmaster > venue site > listing site. Falsy values (empty string, undefined) lose to truthy.
- `embedding`: if any contributing source's embedded text is unchanged, keep the existing embedding; otherwise mark for re-embed.

---

## 10. Search

The Discover view has a search input and city filter chips. Behavior:

- **Empty query:** show all events for enabled cities, sorted by `startUtc` ascending.
- **Non-empty query:**
    1. Pre-filter by enabled cities + window.
    2. If query is a pure date keyword ("tonight", "tomorrow", "saturday", "this weekend"), parse it into a date range and filter — no embedding needed.
    3. Otherwise, embed the query (`taskType: 'RETRIEVAL_QUERY'`, 768 dims), compute cosine similarity against every candidate event's embedding, keep events with similarity ≥ 0.55, sort by similarity desc, then by `startUtc` asc as a secondary key.
    4. If fewer than 5 results pass the threshold, fall back to a substring match on title+venue+description and append those (de-duped by id).

**Cache the query embedding** for 5 minutes so retyping doesn't re-embed.

Cosine similarity is a 10-line function over `Float32Array`s; do not import a library.

---

## 11. UI specifics

### App shell
- `<MantineProvider defaultColorScheme="dark" theme={...}>`
- Single-page, Mantine `<Tabs>` for Discover / Tracked / Stats / Settings, persisted to `localStorage` so reopening returns to the last tab.
- A persistent header with the app title, the Refresh button, and a "last refreshed N min ago" label.
- The Refresh button shows a spinner while running and a per-source progress drawer can be opened by clicking a small chevron next to it (collapsed by default). After the run completes, the drawer offers a "View details →" link that switches to the Stats tab.

### Discover view
- City filter: two `Chip`s (Vancouver / Seattle) — both selected by default, clicking toggles.
- Search bar: `TextInput` with debounce 250ms.
- Results: vertical list of `EventCard`s.
- Each `EventCard` shows: title, venue + city, formatted date/time (local), genre tag, a "Track" toggle button (filled when tracked), source badges (one per contributing source, link out), and an external-link icon to the event URL.
- Empty state: if no events at all, "Hit Refresh to load events." If filters return nothing, "No events match. Try a different search."

### Tracked view
- Sub-tabs: **List** | **Calendar**.
- **List:** same `EventCard`s, sorted by `startUtc`. "Untrack" button replaces "Track."
- **Calendar:** `MonthView` from `@mantine/schedule` on viewports ≥ 768px, `MobileMonthView` below. Map tracked events into `ScheduleEventData` (`{ id, title, start, end, color }`). Use Mantine theme colors keyed off city (`vancouver` → `cyan`, `seattle` → `grape`). Clicking an event opens a `Modal` with full details and an Untrack button.
- The calendar should default to the current month and allow navigation to next/prev month, but events only exist in the 14-day window so most of the calendar will be empty — that's expected, the user will primarily use it as a quick visual layout of what's coming up.

### Stats view

A debugging-oriented view that surfaces what happened on the last refresh. Reads from the `reports` Dexie table.

- **Header:** dropdown to pick which run (default: most recent), showing timestamp + total duration. Below it: chip row with totals (`X sources • Y events • Z embedded • W ms`).
- **Per-source table** (this is the primary content):
    - Columns: Source, City, Status, HTTP, Bytes, Raw → Filtered, Duration, Proxy.
    - Status: green check (ok) / red x (error) / gray dash (skipped).
    - HTTP: status code if any, with color (2xx green, 4xx orange, 5xx red).
    - Bytes: rawBytes (kb), helps spot SPA-rendered shells (anything < 5 KB is suspicious).
    - Raw → Filtered: e.g. `12 → 8` (12 events extracted, 8 within the 14-day window).
    - Duration: ms.
    - Proxy: which proxy succeeded, or `direct` for Ticketmaster.
- **Click a row to expand**: shows all proxy attempts (each with status/error/duration), the full error message if any, and — for HTML sources — the approximate token usage. This is the level of detail you need to debug a broken venue.
- **Footer:** "Stats are kept for the last 10 refreshes."
- The view should render gracefully when there are no reports yet ("No refreshes have run. Click Refresh on the Discover tab to start.").

### Settings view
- Two API key fields: `PasswordInput`s for **Gemini API key** and **Ticketmaster API key**, each with a "Save" button and a "Test" button next to it.
    - Gemini test: a 1-token `generateContent` call.
    - Ticketmaster test: a 1-event search call.
    - Show only the last 4 chars of saved keys; mask the rest with bullets.
- City toggles (Vancouver, Seattle).
- Sources: an `Accordion` per city, each item is a list of `Switch`es for that city's sources.
- "Clear local data" button at the bottom — destructive, requires a confirmation modal. Wipes Dexie + the relevant `localStorage` keys.

### Notifications
- Use `@mantine/notifications` for: refresh complete (with summary "Loaded N events from M sources, K errors"), refresh errors when no Gemini key is set ("Add a Gemini API key in Settings to extract from venue sites"), and when no Ticketmaster key is set ("Add a Ticketmaster API key in Settings to load Ticketmaster events"). Both notifications can fire in the same run if both are missing.

---

## 12. Settings storage details

```ts
// src/lib/settings.ts
const KEY = 'evtagg.settings.v1';

const DEFAULTS: Settings = {
  geminiApiKey: '',
  ticketmasterApiKey: '',
  enabledCities: ['vancouver', 'seattle'],
  enabledSourceIds: SOURCES.filter(s => s.enabledByDefault).map(s => s.id),
  lastRefreshAt: null,
};
```

- Settings live in `localStorage` under a single key as JSON.
- Read on app startup; merge with defaults (additive: any new source added after release gets its default `enabledByDefault`).
- Writes are synchronous (small payload), so no debounce is needed for toggles.
- If `geminiApiKey` is empty, the Refresh button still runs Ticketmaster but skips HTML sources and shows a notification once.
- If `ticketmasterApiKey` is empty, the two Ticketmaster sources are skipped (recorded in `RefreshReport` with `errorMessage: "no Ticketmaster API key set"`).
- Per-source success/failure history is **not** in settings — it lives in the `reports` Dexie table and is rendered by the Stats view.

---

## 13. PWA & deployment

### 13.1 Vite base path

The `base` config in `vite.config.ts` depends on which deployment mode you chose in Step 0.4:

- **No custom domain:** `base: '/<repo-name>/'` (e.g. `'/cascadia-events/'`).
- **Custom domain (e.g. `events.mydomain.com`):** `base: '/'`.

Make this an env-driven decision so the agent can flip it easily:

```ts
// vite.config.ts
const useCustomDomain = process.env.VITE_CUSTOM_DOMAIN === 'true';
export default defineConfig({
  base: useCustomDomain ? '/' : `/${process.env.VITE_REPO_NAME}/`,
  // ...
});
```

The deploy workflow sets these via repo Variables (see 13.4).

### 13.2 PWA manifest & service worker

**`vite-plugin-pwa` config:**
- `registerType: 'autoUpdate'`.
- `workbox.navigateFallback: 'index.html'` for SPA fallback.
- `workbox.globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}']`.
- Manifest:
  ```json
  {
    "name": "<App Name>",
    "short_name": "<App Name>",
    "description": "Vancouver + Seattle events, aggregated.",
    "theme_color": "#1a1b1e",
    "background_color": "#1a1b1e",
    "display": "standalone",
    "start_url": ".",
    "icons": [...]
  }
  ```

### 13.3 GitHub Pages — default URL setup (no custom domain)

1. In the repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Add the workflow at `.github/workflows/deploy.yml`:
    - Trigger on push to `main`.
    - Steps: `actions/checkout`, `actions/setup-node@v4` (Node 20), `npm ci`, `npm run build`, `actions/upload-pages-artifact`, `actions/deploy-pages`.
    - `permissions: { contents: read, pages: write, id-token: write }`.
3. After first successful run, the app is live at `https://<user>.github.io/<repo>/`.
4. Copy `dist/index.html` to `dist/404.html` as a final build step. SPAs occasionally need this for deep-link refreshes; harmless overhead either way.

### 13.4 GitHub Pages — custom domain setup (e.g. `events.mydomain.com`)

#### Files in the repo:

1. **`public/CNAME`** containing exactly the domain on a single line, no protocol, no path:
   ```
   events.mydomain.com
   ```
   This file is copied verbatim into `dist/` by Vite's static-asset handling and tells GitHub Pages which domain to serve.

2. **`vite.config.ts`** uses `base: '/'` (see 13.1).

3. **Repository Variables** (Settings → Secrets and variables → Actions → Variables, **not** Secrets — these are public):
    - `VITE_CUSTOM_DOMAIN` = `true`
    - `VITE_REPO_NAME` = `<repo-name>` (still set, used as a manifest fallback)
    - The deploy workflow exposes both as `env:` to the build step.

#### DNS records on your domain provider:

For a **subdomain** (recommended; `events.mydomain.com`):

Add a single `CNAME` record:

| Type | Name | Value | TTL |
|------|------|-------|-----|
| CNAME | `events` | `<user>.github.io.` | 3600 (or auto) |

(The trailing dot is required by some providers, ignored by others. The hostname is your GitHub username, **not** the repo path.)

For an **apex domain** (`mydomain.com` itself, not recommended for this app):

Add four `A` records pointing to GitHub's Pages IPs (verify current values at https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site if any of these have changed):
- `185.199.108.153`
- `185.199.109.153`
- `185.199.110.153`
- `185.199.111.153`

If using Cloudflare's proxy (orange cloud), set SSL/TLS mode to **Full** (not Flexible) — Flexible breaks GitHub's own HTTPS termination.

#### GitHub Pages config:

1. After pushing the `CNAME` file, go to **Settings → Pages**. The Custom domain field should auto-populate from the file. If not, paste it in and click Save.
2. Wait for the DNS check (green check next to "DNS check successful"). Can take up to ~24 hours but usually completes in minutes.
3. Tick **Enforce HTTPS**. (Available once GitHub finishes provisioning a Let's Encrypt cert for the domain — typically within an hour after DNS propagates.)

#### Verification:

- `dig events.mydomain.com` should resolve to `<user>.github.io`.
- `curl -I https://events.mydomain.com/` should return `200` and `server: GitHub.com`.
- The deployed app's manifest should load at `https://events.mydomain.com/manifest.webmanifest` (no `/<repo>/` prefix).

#### Switching modes later:

To switch from default URL to custom domain (or vice versa) post-launch:

1. Add or remove `public/CNAME`.
2. Flip `VITE_CUSTOM_DOMAIN` repo variable.
3. Push to `main` to trigger a redeploy.
4. Add or remove the DNS record.
5. In **Settings → Pages**, save or clear the custom domain field.

The user will need to clear the PWA cache once after the URL changes (uninstall + reinstall the home-screen app) since the service worker is scoped to the origin.

---

## 14. Build phases (in order)

The agent should commit at the end of each phase. Each phase ends with a working app.

### Phase 1 — Skeleton (Day 1)
- Vite + React + TS + Mantine v9 scaffold with dark theme.
- Tabs for Discover / Tracked / Stats / Settings (placeholder content for all four).
- `Settings` view with **two** API key fields (Gemini + Ticketmaster), each persisting to localStorage and each with a "Test" button (Gemini test pings `generateContent`; Ticketmaster test pings `discovery/v2/events.json` with `size=1`).
- Dexie schema set up (events, tracked, reports tables) but unused.
- Deploy workflow committed and verified by pushing — confirm the app loads at the chosen URL (with or without custom domain).

### Phase 2 — Ticketmaster only
- Source list defined (all sources, but only the two Ticketmaster ones execute).
- `refresh.ts` implements the pipeline for Ticketmaster only.
- `refresh.ts` builds and persists a `RefreshReport` even in this phase — the Stats view starts working immediately.
- `EventCard` + `EventList` render results.
- City filter chips, no search yet.
- Refresh button shows a loading state and writes events + reports to Dexie.
- Discover view reads from Dexie. Stats view reads from Dexie reports table.

### Phase 3 — Tracking + calendar
- "Track" toggle on `EventCard`, persists to `tracked` table.
- Tracked view with List / Calendar sub-tabs.
- Calendar uses `@mantine/schedule` `MonthView` / `MobileMonthView`.
- Untrack flow.

### Phase 4 — Semantic search
- Embed events on insert/update via `gemini-embedding-001` at 768 dims.
- Search bar with hybrid query → cosine ranking + substring fallback.
- Date-keyword shortcut ("tonight", "this weekend").
- Update `RefreshReport.totals.embeddedNew` accordingly.

### Phase 5 — HTML sources
- Proxy fallback chain (`src/lib/proxy.ts`), recording each attempt into `SourceRunResult.proxyAttempts`.
- HTML pre-processing.
- Gemini extractor with JSON schema.
- All Vancouver venues. **Validate each by checking the Stats view after a refresh** — any source returning `rawBytes < 5000` is likely SPA-rendered; mark it `enabledByDefault: false`.
- All Seattle venues. Same validation.
- Listings sites for both cities. Same validation.

### Phase 6 — Polish
- Refresh progress drawer with per-source live status.
- Empty/error states everywhere.
- "Last refreshed N min ago" header label with relative time.
- "Clear local data" with confirmation modal (also clears the `reports` table).
- Stats view: previous-runs dropdown, expandable rows, totals chip row.
- README with setup, screenshots, API key instructions, custom-domain note, and a clear "this is a personal tool, the venue sources may break when sites redesign — check the Stats tab to debug" note.

---

## 15. Hard requirements & gotchas (read this before coding)

1. **Timezones are the #1 source of bugs.** Ticketmaster gives UTC. HTML pages are local time and almost never include the offset. The Gemini extractor prompt explicitly tells the model the page's local timezone — pass `America/Vancouver` or `America/Los_Angeles` per source. Internally, store everything as UTC ISO 8601. Display in local time of the event's city using `dayjs.tz(startUtc).tz(cityTz).format(...)`.

2. **The 14-day window is computed at refresh time, not at app load.** A cached event from yesterday's refresh that's now in the past should be removed during the next refresh's "delete out-of-window" step. The Discover view also filters at render time as a safety net.

3. **Stable event ids.** The `id` is derived from normalized fields. If the dedupe normalization changes, every existing event's id changes and tracked references break. Lock the normalization rules in §9 before shipping Phase 3 and don't change them casually. If you need to change them later, write a migration that maps old ids → new ids in the `tracked` table.

4. **Rate limits on free CORS proxies are real.** A full refresh hits ~16 URLs. corsproxy.io will usually serve all of them; allorigins occasionally hits a 30-req/min unwritten limit. The fallback chain handles this, but do not parallelize the proxy with concurrency >4. Stagger calls slightly (a 100ms jitter between starts).

5. **Some venue sites are SPA-rendered.** They will return a near-empty HTML shell through the proxy and the extractor will return `[]`. This is not a bug; it's a fundamental limitation of the no-server constraint. Detect this early during phase 5 validation. Mark such sources `enabledByDefault: false` and consider replacing them with an alternative URL (some venues have a separate `/calendar.json` or RSS feed — worth checking each one).

6. **Do not log either API key.** Not in console, not in error messages, not in error toasts, not in `RefreshReport.errorMessage`. The `Test` button surface should say "OK" or "401: invalid key" without echoing the key. Stats-view error messages must be sanitized: if a thrown error contains the key string, replace it with `***`.

7. **IndexedDB write batches.** When writing 200+ events post-dedupe, use `db.events.bulkPut(events)` in a single transaction. Avoid one `put` per event in a loop — it's 50× slower.

8. **Don't use `localStorage` for events.** It's synchronous and ~5 MB. A few hundred events with embeddings will exceed the budget. Embeddings stay in IndexedDB.

9. **JSON-mode in Gemini is strict — and lenient at the wrong moments.** Always validate the parsed array with a tiny Zod schema (or hand-rolled type guard) before normalizing. Models occasionally invent a `startUtc` like `"2026-13-32T..."` — drop those rows, don't crash the whole source.

10. **Mantine v9 is recent (released ~April 2026).** If `@mantine/schedule` doesn't behave as documented, there is fallback: render `Calendar` from `@mantine/dates` with `renderDay` and an `Indicator` per tracked-event date, and a side panel showing that day's events. Do not block on schedule-component issues; ship the fallback if needed and revisit.

11. **Do not invent venue URLs.** Every URL in §5 should be opened in a browser before being trusted in production. If a URL has changed, update §5 and `sources.ts` together.

12. **Service worker caching can mask broken refreshes during dev.** During Phase 1–2 development, set `registerType: 'prompt'` and disable SW in dev mode entirely (`devOptions: { enabled: false }`). Switch to `autoUpdate` only at Phase 6.

13. **Two keys, period.** The brief is "stored locally" — that means *both* the Gemini key and the Ticketmaster key are entered by the user in Settings and stored in `localStorage`. Do not bundle either key in the source code (it would be public via the GH Pages JS bundle). Do not add an OpenAI fallback, a Mapbox key, a Sentry DSN, anything else. Two keys total: Gemini and Ticketmaster. No more.

14. **The `CNAME` file is special.** GitHub Pages reads it from the deployed artifact root and uses it to validate the custom domain. Place it in `public/CNAME` (so Vite copies it to `dist/CNAME`). Do not commit a `CNAME` containing a different domain than the one configured in **Settings → Pages** — GitHub will keep overwriting one or the other on each deploy and you'll see flapping. If you change the domain, change both at once.

---

## 16. Acceptance criteria

The project is done when all of the following are true:

- The PWA installs to home screen on iOS and Android, opens with the dark theme, and works offline for previously loaded events.
- A fresh user with valid Gemini and Ticketmaster API keys can click Refresh once and see ≥ 30 events spanning both cities (assuming a normal weekday).
- Searching "rock shows" surfaces concert events first; "comedy" surfaces comedy events; "this weekend" surfaces only Sat/Sun events.
- Tracking an event makes it appear in both the List and Calendar sub-tabs of the Tracked view immediately.
- The Stats tab, after a refresh, shows one row per source with HTTP status, byte count, raw → filtered event count, duration, and proxy used. Clicking a row reveals all proxy attempts for that source.
- Closing the app, reopening it, and clicking the same tab returns to the same state. Tracked events and the last 10 refresh reports persist across reloads.
- Disabling a source in Settings and clicking Refresh removes that source's contributions on the next pass (events still attributed to other sources remain).
- Clearing the Gemini key disables HTML extraction but Ticketmaster still works (and vice versa).
- All operations stay under 5 MB of IndexedDB usage in steady state.
- The deployed site runs at the chosen URL (default GH Pages URL or custom domain) with no console errors on load and a valid HTTPS cert.

---

## 17. README contents (for the user)

Include a README with:
1. One-paragraph description (PNW events aggregator, Vancouver + Seattle, 14-day window, personal use).
2. **Setup:**
    - Get a Gemini API key at https://aistudio.google.com/apikey.
    - Get a Ticketmaster Discovery API key at https://developer.ticketmaster.com/.
    - Open the app, go to Settings, paste both keys, hit Save (and optionally Test on each).
    - Switch to the Discover tab and click Refresh.
3. **Custom domain (optional):** brief paragraph explaining that the app supports a custom subdomain via the `CNAME` file and the `VITE_CUSTOM_DOMAIN` repo variable; link to §13 of the plan or to GitHub's official docs.
4. **Debugging a broken venue:** if Discover seems thin or a specific venue is missing events, open the **Stats** tab and look for that source. Status code, byte count, and raw → filtered numbers tell you whether the fetch failed, the page was empty (likely SPA-rendered), or the extractor returned nothing useful. Toggle the source off in Settings if it's persistently broken.
5. A note that this is a personal tool, that venue scrapers may break when sites redesign, and that the user is responsible for respecting each source's terms of service.
6. License: MIT.
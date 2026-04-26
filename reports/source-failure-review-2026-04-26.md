# Source Failure Review (2026-04-26)

## Scope
This review explains why sources in your latest refresh run failed (hard errors) or returned `0 -> 0` (soft failures), using reproducible diagnostics run on `2026-04-26`.

## Inputs
- Your reported Stats table (run summary).
- Fresh diagnostics run locally with scripts in this repo:
  - `scripts/source_failure_diagnostics.mjs`
  - `scripts/source_date_token_analysis.mjs`
  - `scripts/source_alternative_url_probe.mjs`

Generated artifacts:
- `reports/source_failure_diagnostics.json`
- `reports/source_date_token_analysis.json`
- `reports/source_alternative_url_probe.json`

## Executive Summary
1. Ticketmaster hard failures are configuration/runtime-path failures, not upstream data failures.
2. Destination Vancouver and Visit Seattle hard failures are extraction-stage failures; both pages are heavy and highly likely to trigger Gemini retries/rate limiting.
3. Most `ok` + `0 -> 0` rows are not “healthy”; several source URLs are dead/404 or venue landing pages with no directly extractable upcoming events.
4. A major systemic issue is preprocessing: many sites keep date/event payloads in script blocks, and the current extractor removes all script content before LLM extraction.

## Hard Failures (Status = error)

### 1) Ticketmaster Discovery (Vancouver/Seattle)
Observed:
- `HTTP: —`, `Bytes: —`, `Duration: 0 ms`, Proxy displayed as `direct`.

Diagnosis:
- This pattern indicates the request is failing before network fetch starts.
- In current code, Ticketmaster requires at least one enabled proxy in `POST JSON` mode.
- If none are available, it throws immediately (`no secure Ticketmaster proxy configured ...`) and no HTTP status/bytes are recorded.
- Stats UI prints `direct` when `proxyUsed` is absent, which is misleading in this specific failure mode.

Confidence: High.

### 2) Destination Vancouver
Observed:
- `HTTP: 200`, large body (`~1.2 MB`), `0 -> 0`, status `error`.

Diagnostics:
- `rawDateTokens: 870`
- `postStripDateTokens: 0`
- `lostByStrip: 870`

Diagnosis:
- The fetch works, but preprocessing removes nearly all date signal before extraction.
- Then extraction has little/no parseable event date context and is prone to retries/timeout/rate-limit failure under load.

Confidence: High.

### 3) Visit Seattle
Observed:
- `HTTP: 200`, large body (`~281 KB`), `0 -> 0`, status `error`.

Diagnostics for current URL `https://visitseattle.org/events/`:
- Title indicates a search page (`You searched for - Visit Seattle`).
- `rawDateTokens: 11`
- `postStripDateTokens: 0`

Diagnosis:
- Current source URL is not the canonical events listing page and has weak extractable signal.
- Extraction likely fails after retries (consistent with prior Gemini 429 behavior).

Confidence: High.

## Soft Failures (Status ok, but `0 -> 0`)
These are operationally degraded even when marked `ok`.

| Source | Current URL state | Root cause | Suggested replacement/probe |
|---|---|---|---|
| Commodore Ballroom | 200 | Date signal is script-heavy; stripping scripts removes all date tokens (`474 -> 0`) | Keep URL, but extractor preprocessing likely needs to preserve event-bearing JSON/script fragments |
| Daily Hive Vancouver | 404 | Source URL is dead | `https://dailyhive.com/vancouver/listed/events` (200, strong date token presence) |
| Fox Cabaret | 404 | Source URL is dead | `https://www.foxcabaret.com/monthly-calendar` (200) |
| Hollywood Theatre | 404 | Source URL is dead | Need updated URL (current one is definitively invalid) |
| Neptune / Paramount / Moore | 200 | Venue pages are mostly shell/info pages; weak direct event listing signal | Probe `https://www.stgpresents.org/calendar` and filter by venue |
| The Crocodile | 404 | Source URL is dead | Root page links to external Ticketweb org calendar |
| The Showbox | 404 | Source URL is dead | Root site (`https://www.showboxpresents.com/`) is live with date tokens |
| The Stranger | 200 | Extractable dates exist but many likely outside 14-day window; script stripping also removes many tokens | Keep; consider source-specific extraction prompt/slice |
| Vogue Theatre | 200 | Very weak event/date signal on page | Find alternate listing endpoint/feed |

## Systemic Technical Findings

### A) Script stripping is too aggressive for modern event sites
From `reports/source_date_token_analysis.json`, several sources show severe date-token collapse after script removal:
- Commodore: `474 -> 0`
- Destination Vancouver: `870 -> 0`
- Do206: `112 -> 1`
- Moore: `21 -> 0`
- Visit Seattle: `11 -> 0`

Interpretation:
- Many sites embed event/date data in script payloads (`application/ld+json`, hydration blobs, inline JSON).
- Removing all script blocks before extraction destroys signal for those sources.

### B) Multiple source URLs in config are stale
Confirmed 404s for currently configured URLs:
- Daily Hive
- Fox Cabaret
- Hollywood Theatre
- The Crocodile
- The Showbox

### C) Gemini failures are concentrated on heavy/low-signal pages
Even with pacing improvements, pages that are very large and low in post-processed signal still generate extraction failures (and long durations).

## Source-by-Source Failure Diagnosis (from your Stats)

- **Ticketmaster Discovery (Vancouver)**: immediate pre-fetch failure; secure POST-JSON proxy likely not configured/enabled.
- **Ticketmaster Discovery (Seattle)**: same as above.
- **Destination Vancouver**: fetch OK, extraction failed due low usable signal after preprocessing + high request cost.
- **Visit Seattle**: fetch OK, extraction failed; current URL is non-canonical search page and low-signal post-preprocessing.

## Recommended Fix Sequence (for code changes later)
1. Add explicit Stats error text for Ticketmaster pre-fetch config failure (`no secure proxy configured`) and avoid displaying fallback `direct` when no fetch occurred.
2. Update stale source URLs immediately (Daily Hive, Fox, Hollywood, Crocodile, Showbox).
3. Relax preprocessing for script-heavy sources:
   - Keep `application/ld+json` blocks,
   - Keep small JSON-bearing script snippets,
   - Or apply per-source preprocess profiles.
4. Add source-specific URLs for known aggregators:
   - Visit Seattle: `/things-to-do/events/`
   - Destination Vancouver: `/events/events-calendar`
   - STG venues: central calendar + venue filtering.
5. Keep Gemini pacing and extraction semaphore at conservative levels for large pages.

## Repro Commands
```bash
node scripts/source_failure_diagnostics.mjs > reports/source_failure_diagnostics.json
node scripts/source_date_token_analysis.mjs > reports/source_date_token_analysis.json
node scripts/source_alternative_url_probe.mjs > reports/source_alternative_url_probe.json
```

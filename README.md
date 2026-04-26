# Cascade Nights

Cascade Nights is a personal PNW events aggregator for Vancouver, BC and Seattle, WA. It pulls a 14-day window of events from Ticketmaster and selected venue/listings pages, stores everything in your browser, and supports semantic search plus tracked list/calendar views.

## Setup

1. Get a Gemini API key at https://aistudio.google.com/apikey.
2. Get a Ticketmaster Discovery API key at https://developer.ticketmaster.com/.
3. Open the app and go to Settings.
4. Paste both keys, click Save for each, then optionally click Test.
5. Configure proxies in Settings (see Proxy Configuration below).
6. Go to Discover and click Refresh.

## Proxy Configuration

The app now supports a configurable ordered proxy list in Settings.

- `Query URL` mode: proxy endpoint receives `encodeURIComponent(url)` appended to endpoint.
- `Path URL` mode: proxy endpoint receives raw target URL appended.
- `POST JSON` mode: proxy endpoint is called with `POST { "url": "..." }`.

For Ticketmaster, configure at least one enabled `POST JSON` proxy to avoid exposing your API key in request URLs.

The repository includes a Cloudflare Worker example at `cloudflare-proxy/pnw-events-proxy/src/index.js` that supports this mode.

## Custom Domain (Optional)

This app supports GitHub Pages on either the default `https://<user>.github.io/<repo>/` URL or a custom subdomain. Use `public/CNAME` for your domain and set `VITE_CUSTOM_DOMAIN=true` in GitHub Actions repo variables when deploying at domain root. See GitHub Pages custom domain docs: https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site.

## Debugging Venue Sources

If Discover seems thin or a specific venue is missing:

1. Open the Stats tab.
2. Find the source row and inspect status, HTTP code, bytes, and raw → filtered counts.
3. Expand the source row to inspect proxy attempts and extractor token usage.
4. If a source is persistently failing or returning empty shells, toggle it off in Settings.

## Notes

This is a personal tool. Venue/listing scrapers can break when sites redesign, and you are responsible for respecting each source site’s terms of service.

## License

MIT

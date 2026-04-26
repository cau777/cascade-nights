#!/usr/bin/env node

const sources = [
  { name: 'Commodore Ballroom', url: 'https://www.commodoreballroom.com/shows', status: 'ok', rawFiltered: '0→0' },
  { name: 'Daily Hive Vancouver', url: 'https://dailyhive.com/vancouver/events', status: 'ok', rawFiltered: '0→0' },
  { name: 'Destination Vancouver', url: 'https://www.destinationvancouver.com/events/', status: 'error', rawFiltered: '0→0' },
  { name: 'Fox Cabaret', url: 'https://www.foxcabaret.com/calendar', status: 'ok', rawFiltered: '0→0' },
  { name: 'Hollywood Theatre', url: 'https://hollywoodtheatre.ca/upcoming-events/', status: 'ok', rawFiltered: '0→0' },
  { name: 'Neptune Theatre', url: 'https://www.stgpresents.org/neptune', status: 'ok', rawFiltered: '0→0' },
  { name: 'Paramount Theatre', url: 'https://www.stgpresents.org/paramount', status: 'ok', rawFiltered: '0→0' },
  { name: 'The Crocodile', url: 'https://www.thecrocodile.com/events', status: 'ok', rawFiltered: '0→0' },
  { name: 'The Showbox', url: 'https://www.showboxpresents.com/shows', status: 'ok', rawFiltered: '0→0' },
  { name: 'The Stranger calendar', url: 'https://www.thestranger.com/events', status: 'ok', rawFiltered: '0→0' },
  { name: 'Visit Seattle', url: 'https://visitseattle.org/events/', status: 'error', rawFiltered: '0→0' },
  { name: 'Vogue Theatre', url: 'https://voguetheatre.com/events/', status: 'ok', rawFiltered: '0→0' },
];

const MONTHS = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const now = new Date();
const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
const end = new Date(start.getTime() + 14 * 24 * 60 * 60 * 1000);

function stripHtml(input) {
  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
    .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, ' ')
    .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function dateInRange(date) {
  return date >= start && date <= end;
}

function parseIsoDates(text) {
  const out = [];
  const regex = /\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/g;
  let match;
  while ((match = regex.exec(text))) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month, day));
    if (!Number.isNaN(date.getTime())) {
      out.push(date);
    }
  }
  return out;
}

function parseMonthDates(text) {
  const out = [];
  const regex = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2})(?:,\s*(20\d{2}))?\b/gi;
  let match;
  while ((match = regex.exec(text))) {
    const monthRaw = match[1]?.toLowerCase();
    const day = Number(match[2]);
    const explicitYear = match[3] ? Number(match[3]) : null;
    const monthIndex = MONTHS[monthRaw];
    if (monthIndex === undefined) continue;

    const year = explicitYear ?? now.getUTCFullYear();
    let date = new Date(Date.UTC(year, monthIndex, day));

    if (!explicitYear && date < new Date(start.getTime() - 180 * 24 * 60 * 60 * 1000)) {
      date = new Date(Date.UTC(year + 1, monthIndex, day));
    }

    if (!Number.isNaN(date.getTime())) {
      out.push(date);
    }
  }
  return out;
}

function summarizeDates(dates) {
  const total = dates.length;
  const in14 = dates.filter(dateInRange).length;
  const unique = new Set(dates.map((d) => d.toISOString().slice(0, 10))).size;
  return { total, in14, unique };
}

async function inspectSource(source) {
  const started = Date.now();
  try {
    const response = await fetch(source.url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; CascadeNightsDiagnostics/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    const html = await response.text();
    const text = stripHtml(html);

    const iso = parseIsoDates(text);
    const month = parseMonthDates(text);

    const isoSummary = summarizeDates(iso);
    const monthSummary = summarizeDates(month);

    const eventJsonLdCount = (html.match(/"@type"\s*:\s*"Event"/g) ?? []).length;
    const hasClientHydration = /__NEXT_DATA__|webpackJsonp|window\.__NUXT__/i.test(html);

    return {
      name: source.name,
      url: source.url,
      status: source.status,
      rawFiltered: source.rawFiltered,
      httpStatus: response.status,
      bytes: html.length,
      durationMs: Date.now() - started,
      isoTotal: isoSummary.total,
      isoIn14d: isoSummary.in14,
      monthTotal: monthSummary.total,
      monthIn14d: monthSummary.in14,
      jsonLdEvents: eventJsonLdCount,
      likelyHydrated: hasClientHydration,
      sampleText: text.slice(0, 220),
    };
  } catch (error) {
    return {
      name: source.name,
      url: source.url,
      status: source.status,
      rawFiltered: source.rawFiltered,
      error: error instanceof Error ? error.message : String(error),
      durationMs: Date.now() - started,
    };
  }
}

async function main() {
  const results = [];
  for (const source of sources) {
    // keep requests polite and stable
    await new Promise((resolve) => setTimeout(resolve, 400));
    results.push(await inspectSource(source));
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    windowStart: start.toISOString(),
    windowEnd: end.toISOString(),
    results,
  };

  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

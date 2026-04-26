#!/usr/bin/env node

const candidates = [
  ['Daily Hive alt', 'https://dailyhive.com/vancouver/listed/events'],
  ['Fox Cabaret alt', 'https://www.foxcabaret.com/monthly-calendar'],
  ['Visit Seattle alt', 'https://visitseattle.org/things-to-do/events/'],
  ['Destination Vancouver alt', 'https://www.destinationvancouver.com/events/events-calendar'],
  ['STG calendar alt', 'https://www.stgpresents.org/calendar'],
  ['Showbox root alt', 'https://www.showboxpresents.com/'],
];

const monthRe = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}\b/gi;
const isoRe = /20\d\d[-/]\d{1,2}[-/]\d{1,2}/g;

const out = [];
for (const [name, url] of candidates) {
  const startedAt = Date.now();
  try {
    const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const html = await response.text();

    out.push({
      name,
      url,
      status: response.status,
      bytes: html.length,
      durationMs: Date.now() - startedAt,
      monthDateTokens: (html.match(monthRe) || []).length,
      isoDateTokens: (html.match(isoRe) || []).length,
      title: (html.match(/<title>([^<]+)/i) || [null, ''])[1],
    });
  } catch (error) {
    out.push({
      name,
      url,
      error: error instanceof Error ? error.message : String(error),
      durationMs: Date.now() - startedAt,
    });
  }

  await new Promise((resolve) => setTimeout(resolve, 250));
}

process.stdout.write(`${JSON.stringify({ generatedAt: new Date().toISOString(), probe: out }, null, 2)}\n`);

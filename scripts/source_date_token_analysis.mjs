#!/usr/bin/env node

const sources = [
  ['Commodore Ballroom', 'https://www.commodoreballroom.com/shows'],
  ['Daily Hive Vancouver', 'https://dailyhive.com/vancouver/events'],
  ['Destination Vancouver', 'https://www.destinationvancouver.com/events/'],
  ['Do206', 'https://do206.com/events'],
  ['Fox Cabaret', 'https://www.foxcabaret.com/calendar'],
  ['Georgia Straight', 'https://www.straight.com/listings'],
  ['Hollywood Theatre', 'https://hollywoodtheatre.ca/upcoming-events/'],
  ['Moore Theatre', 'https://www.stgpresents.org/moore'],
  ['Neptune Theatre', 'https://www.stgpresents.org/neptune'],
  ['Neumos', 'https://www.neumos.com/events'],
  ['Paramount Theatre', 'https://www.stgpresents.org/paramount'],
  ['The Crocodile', 'https://www.thecrocodile.com/events'],
  ['The Showbox', 'https://www.showboxpresents.com/shows'],
  ['The Stranger', 'https://www.thestranger.com/events'],
  ['Visit Seattle', 'https://visitseattle.org/events/'],
  ['Vogue Theatre', 'https://voguetheatre.com/events/'],
];

const monthRe = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}\b/gi;
const isoRe = /20\d\d[-/]\d{1,2}[-/]\d{1,2}/g;

function countDateTokens(input) {
  return (input.match(monthRe) || []).length + (input.match(isoRe) || []).length;
}

function stripLikeExtractor(html) {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
    .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, ' ')
    .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const out = [];
for (const [name, url] of sources) {
  const startedAt = Date.now();
  try {
    const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const html = await response.text();
    const stripped = stripLikeExtractor(html);

    out.push({
      name,
      url,
      status: response.status,
      bytes: html.length,
      durationMs: Date.now() - startedAt,
      rawDateTokens: countDateTokens(html),
      postStripDateTokens: countDateTokens(stripped),
      lostByStrip: countDateTokens(html) - countDateTokens(stripped),
      ldJsonScripts: (html.match(/application\/ld\+json/gi) || []).length,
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

process.stdout.write(
  `${JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      analysis: out,
    },
    null,
    2,
  )}\n`,
);

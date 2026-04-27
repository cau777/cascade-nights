import type { City, RawEvent, SourceDef } from '../types';
import { extractEventsFromHtml } from './openai';

const DATE_HINT_RE = /(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|\d{4}-\d{2}-\d{2})/gi;

function stripBlocks(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
    .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, ' ')
    .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, ' ');
}

function preserveAllowedAttributes(html: string): string {
  return html.replace(/<([a-z0-9-]+)([^>]*)>/gi, (_full, tag: string, attrs: string) => {
    const matches = Array.from(
      attrs.matchAll(/\s([a-zA-Z:-]+)=("[^"]*"|'[^']*'|[^\s>]+)/g),
    ) as RegExpMatchArray[];

    const allowed = matches
      .map((match) => {
        const attr = match[1];
        const value = match[2];

        if (!attr || !value) {
          return '';
        }

        if (!['href', 'datetime', 'src', 'alt', 'class'].includes(attr.toLowerCase())) {
          return '';
        }

        return ` ${attr}=${value}`;
      })
      .join('');

    return `<${tag}${allowed}>`;
  });
}

function densestSlice(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }

  const windowSize = 20_000;
  let bestStart = 0;
  let bestScore = -1;

  for (let start = 0; start < text.length; start += 5000) {
    const slice = text.slice(start, start + windowSize);
    const score = (slice.match(DATE_HINT_RE) ?? []).length;

    if (score > bestScore) {
      bestScore = score;
      bestStart = start;
    }
  }

  const start = Math.max(0, bestStart - 10_000);
  const end = Math.min(text.length, bestStart + windowSize + 10_000);
  return text.slice(start, end).slice(0, maxLength);
}

export function preprocessHtml(html: string): string {
  const stripped = stripBlocks(html);
  const compact = preserveAllowedAttributes(stripped).replace(/\s+/g, ' ').trim();
  return densestSlice(compact, 80_000);
}

function sourceTimezone(city: City): string {
  return city === 'vancouver' ? 'America/Vancouver' : 'America/Los_Angeles';
}

function toAbsoluteUrl(value: string | undefined, baseUrl: string): string | undefined {
  if (!value) {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith('data:')) {
    return undefined;
  }

  try {
    const absolute = new URL(trimmed, baseUrl).toString();
    if (!absolute.startsWith('http://') && !absolute.startsWith('https://')) {
      return undefined;
    }
    return absolute;
  } catch {
    return undefined;
  }
}

function extractPageImageUrl(html: string, pageUrl: string): string | undefined {
  const patterns = [
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["'][^>]*>/i,
    /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["'][^>]*>/i,
    /<meta[^>]+itemprop=["']image["'][^>]+content=["']([^"']+)["'][^>]*>/i,
    /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["'][^>]*>/i,
    /<img[^>]+src=["']([^"']+)["'][^>]*>/i,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    const candidate = toAbsoluteUrl(match?.[1], pageUrl);
    if (candidate) {
      return candidate;
    }
  }

  return undefined;
}

function pickEventImageUrl(
  imageUrlFromModel: string | undefined,
  eventUrl: string,
  pageImageUrl: string | undefined,
): string | undefined {
  return toAbsoluteUrl(imageUrlFromModel, eventUrl) ?? pageImageUrl;
}

function isValidRawEvent(event: Partial<RawEvent>): event is RawEvent {
  if (!event.title || !event.startUtc || !event.venue || !event.sourceId || !event.city) {
    return false;
  }

  const parsed = Date.parse(event.startUtc);
  return Number.isFinite(parsed);
}

export async function extractRawEventsFromHtml(
  source: SourceDef,
  html: string,
  apiKey: string,
): Promise<{ events: RawEvent[]; tokensIn: number; tokensOut: number }> {
  const prepared = preprocessHtml(html);
  const approxTokensIn = Math.ceil(prepared.length / 4);
  const pageImageUrl = extractPageImageUrl(html, source.url);
  const extracted = await extractEventsFromHtml({
    html: prepared,
    apiKey,
    city: source.city,
    defaultVenue: source.name,
    pageUrl: source.url,
    tz: sourceTimezone(source.city),
  });

  const rawEvents = extracted
    .map((event) => {
      const eventUrl = event.url?.trim() || source.url;

      return {
        sourceId: source.id,
        city: source.city,
        title: event.title?.trim() ?? '',
        startUtc: event.startUtc?.trim() ?? '',
        endUtc: event.endUtc?.trim(),
        venue: event.venue?.trim() || source.name,
        url: eventUrl,
        description: event.description?.trim().slice(0, 280),
        genre: event.genre?.trim(),
        price: event.price?.trim(),
        imageUrl: pickEventImageUrl(event.imageUrl?.trim(), eventUrl, pageImageUrl),
      };
    })
    .filter(isValidRawEvent);

  return {
    events: rawEvents,
    tokensIn: approxTokensIn,
    tokensOut: Math.ceil(JSON.stringify(extracted).length / 4),
  };
}

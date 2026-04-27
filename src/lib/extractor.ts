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

function eventTypeMatches(value: unknown): boolean {
  if (typeof value === 'string') {
    return value.toLowerCase() === 'event';
  }
  if (Array.isArray(value)) {
    return value.some((item) => typeof item === 'string' && item.toLowerCase() === 'event');
  }
  return false;
}

function extractJsonLdHints(html: string): string {
  const scripts = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  if (scripts.length === 0) {
    return '';
  }

  const lines: string[] = [];
  for (const scriptMatch of scripts) {
    const raw = scriptMatch[1]?.trim();
    if (!raw) {
      continue;
    }

    try {
      const parsed = JSON.parse(raw) as unknown;
      const nodes = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { '@graph'?: unknown[] })['@graph'])
          ? (parsed as { '@graph': unknown[] })['@graph']
          : [parsed];

      for (const node of nodes) {
        if (!node || typeof node !== 'object') {
          continue;
        }

        const record = node as Record<string, unknown>;
        if (!eventTypeMatches(record['@type']) && !record.startDate) {
          continue;
        }

        const name = typeof record.name === 'string' ? record.name : '';
        const startDate = typeof record.startDate === 'string' ? record.startDate : '';
        const endDate = typeof record.endDate === 'string' ? record.endDate : '';
        const url = typeof record.url === 'string' ? record.url : '';
        const location =
          typeof record.location === 'string'
            ? record.location
            : typeof record.location === 'object' && record.location
              ? ((record.location as { name?: unknown }).name as string | undefined) ?? ''
              : '';

        const parts = [
          name ? `name=${name}` : '',
          startDate ? `startDate=${startDate}` : '',
          endDate ? `endDate=${endDate}` : '',
          location ? `location=${location}` : '',
          url ? `url=${url}` : '',
        ].filter(Boolean);

        if (parts.length > 0) {
          lines.push(`- ${parts.join(' | ')}`);
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks.
    }
  }

  if (lines.length === 0) {
    return '';
  }

  return ['JSON-LD Event Hints:', ...lines].join('\n');
}

function collapseText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function elementToMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? '';
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const element = node as HTMLElement;
  const tag = element.tagName.toLowerCase();
  const children = Array.from(element.childNodes).map((child) => elementToMarkdown(child)).join('');
  const content = collapseText(children);

  if (tag === 'br') {
    return '\n';
  }

  if (/^h[1-6]$/.test(tag)) {
    const level = Number(tag[1] ?? '1');
    return content ? `\n${'#'.repeat(level)} ${content}\n` : '';
  }

  if (tag === 'a') {
    const href = element.getAttribute('href');
    if (!content) {
      return '';
    }
    return href ? `[${content}](${href})` : content;
  }

  if (tag === 'img') {
    const src = element.getAttribute('src');
    if (!src) {
      return '';
    }
    const alt = collapseText(element.getAttribute('alt') ?? '');
    return alt ? `![${alt}](${src})` : `![](${src})`;
  }

  if (tag === 'time') {
    const datetime = element.getAttribute('datetime');
    if (!content) {
      return datetime ? `[time:${datetime}]` : '';
    }
    return datetime ? `${content} (${datetime})` : content;
  }

  if (tag === 'li') {
    return content ? `- ${content}\n` : '';
  }

  if (['p', 'div', 'section', 'article', 'header', 'footer', 'ul', 'ol', 'table', 'tr'].includes(tag)) {
    return content ? `\n${content}\n` : '';
  }

  if (['td', 'th'].includes(tag)) {
    return content ? `${content} | ` : '';
  }

  return children;
}

function htmlToMarkdown(html: string): string {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    return elementToMarkdown(doc.body);
  } catch {
    return html.replace(/<[^>]+>/g, ' ');
  }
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
  const jsonLdHints = extractJsonLdHints(html);
  const stripped = stripBlocks(html);
  const markdown = htmlToMarkdown(stripped);
  const combined = jsonLdHints ? `${jsonLdHints}\n\n${markdown}` : markdown;
  const compact = combined
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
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

function classifyInvalidRawEvent(event: Partial<RawEvent>): string {
  if (!event.title) {
    return 'missing_title';
  }
  if (!event.startUtc) {
    return 'missing_startUtc';
  }
  if (!event.venue) {
    return 'missing_venue';
  }
  if (!event.sourceId) {
    return 'missing_sourceId';
  }
  if (!event.city) {
    return 'missing_city';
  }
  if (!Number.isFinite(Date.parse(event.startUtc))) {
    return 'invalid_startUtc';
  }
  return 'unknown';
}

export async function extractRawEventsFromHtml(
  source: SourceDef,
  html: string,
  apiKey: string,
): Promise<{ events: RawEvent[]; tokensIn: number; tokensOut: number }> {
  const label = `${source.id} (${source.city}/${source.kind})`;
  const preprocessStart = Date.now();
  const prepared = preprocessHtml(html);
  const approxTokensIn = Math.ceil(prepared.length / 4);
  const pageImageUrl = extractPageImageUrl(html, source.url);
  console.info(`[extractor] preprocess ${label}`, {
    htmlBytes: html.length,
    preparedBytes: prepared.length,
    approxTokensIn,
    pageImageUrlDetected: Boolean(pageImageUrl),
    durationMs: Date.now() - preprocessStart,
  });

  const modelStart = Date.now();
  const extracted = await extractEventsFromHtml({
    html: prepared,
    apiKey,
    city: source.city,
    defaultVenue: source.name,
    pageUrl: source.url,
    tz: sourceTimezone(source.city),
  });
  console.info(`[extractor] model-output ${label}`, {
    extractedCount: extracted.length,
    durationMs: Date.now() - modelStart,
  });

  const mappedEvents = extracted.map((event) => {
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
  });

  const invalidCounts = new Map<string, number>();
  const rawEvents = mappedEvents.filter((event) => {
    const valid = isValidRawEvent(event);
    if (!valid) {
      const reason = classifyInvalidRawEvent(event);
      invalidCounts.set(reason, (invalidCounts.get(reason) ?? 0) + 1);
    }
    return valid;
  });

  if (invalidCounts.size > 0) {
    console.warn(`[extractor] dropped-invalid-events ${label}`, {
      invalidTotal: mappedEvents.length - rawEvents.length,
      reasons: Object.fromEntries(invalidCounts.entries()),
    });
  }

  console.info(`[extractor] final-events ${label}`, {
    mappedCount: mappedEvents.length,
    validCount: rawEvents.length,
    approxTokensOut: Math.ceil(JSON.stringify(extracted).length / 4),
  });

  return {
    events: rawEvents,
    tokensIn: approxTokensIn,
    tokensOut: Math.ceil(JSON.stringify(extracted).length / 4),
  };
}

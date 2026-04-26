import type { City, Event } from '../types';

const GENERATE_MODEL = 'models/gemini-2.5-flash';
const EMBED_MODEL = 'models/gemini-embedding-001';
const EMBED_DIM = 768;
const GEMINI_REQUEST_SPACING_MS = 1500;

interface EmbedResponse {
  embeddings?: Array<{
    values?: number[];
  }>;
}

interface ExtractedEvent {
  title?: string;
  startUtc?: string;
  endUtc?: string;
  venue?: string;
  url?: string;
  description?: string;
  price?: string;
  genre?: string;
  imageUrl?: string;
}

interface ExtractInput {
  apiKey: string;
  html: string;
  city: City;
  defaultVenue: string;
  pageUrl: string;
  tz: string;
}

const queryEmbeddingCache = new Map<string, { expiresAt: number; embedding: number[] }>();
let nextGeminiRequestAt = 0;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function parseRetryAfterMs(value: string | null): number | null {
  if (!value) {
    return null;
  }

  const asSeconds = Number(value);
  if (Number.isFinite(asSeconds)) {
    return Math.max(0, asSeconds) * 1000;
  }

  const asDate = Date.parse(value);
  if (Number.isFinite(asDate)) {
    return Math.max(0, asDate - Date.now());
  }

  return null;
}

async function waitForGeminiSlot() {
  const now = Date.now();
  if (now < nextGeminiRequestAt) {
    await wait(nextGeminiRequestAt - now);
  }
}

function reserveNextGeminiSlot() {
  nextGeminiRequestAt = Date.now() + GEMINI_REQUEST_SPACING_MS;
}

function logFinalError(scope: string, message: string) {
  console.error(`[gemini] ${scope}: ${message}`);
}

async function fetchWithBackoff(
  scope: string,
  url: string,
  init: RequestInit,
  retries = 3,
): Promise<Response> {
  let delay = 2000;
  let lastResponse: Response | null = null;
  let lastThrown: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      await waitForGeminiSlot();
      const response = await fetch(url, init);
      reserveNextGeminiSlot();
      lastResponse = response;

      if (response.ok) {
        return response;
      }

      const retriable = [429, 500, 502, 503, 504].includes(response.status);
      if (!retriable || attempt === retries) {
        logFinalError(scope, `HTTP ${response.status} after ${attempt + 1} attempt(s)`);
        return response;
      }

      const retryAfterMs = parseRetryAfterMs(response.headers.get('Retry-After'));
      const jitter = Math.floor(Math.random() * 600);
      const sleepMs = retryAfterMs ?? delay + jitter;
      await wait(sleepMs);
      delay *= 2;
    } catch (error) {
      lastThrown = error;

      if (attempt === retries) {
        const message = error instanceof Error ? error.message : String(error);
        logFinalError(scope, `${message} after ${attempt + 1} attempt(s)`);
        throw error;
      }

      const jitter = Math.floor(Math.random() * 600);
      await wait(delay + jitter);
      delay *= 2;
    }
  }

  if (lastResponse) {
    return lastResponse;
  }

  throw (lastThrown as Error);
}

function sanitizeErrorMessage(message: string, apiKey: string): string {
  return message.replaceAll(apiKey, '***');
}

function geminiHeaders(apiKey: string): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'x-goog-api-key': apiKey,
  };
}

export async function testGeminiApiKey(apiKey: string): Promise<void> {
  const url = `https://generativelanguage.googleapis.com/v1beta/${GENERATE_MODEL}:generateContent`;

  const response = await fetchWithBackoff(
    'test-key',
    url,
    {
      method: 'POST',
      headers: geminiHeaders(apiKey),
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'ok' }] }],
        generationConfig: {
          maxOutputTokens: 1,
        },
      }),
    },
    1,
  );

  if (!response.ok) {
    throw new Error(`${response.status}: Gemini API test failed`);
  }
}

export async function extractEventsFromHtml({
  apiKey,
  html,
  city,
  defaultVenue,
  pageUrl,
  tz,
}: ExtractInput): Promise<ExtractedEvent[]> {
  const now = new Date();
  const plus14 = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  const todayIso = now.toISOString();
  const plus14Iso = plus14.toISOString();

  const prompt = [
    'You are extracting upcoming events from the HTML of a venue or listings page.',
    'Return ONLY a JSON array matching the provided schema. No prose, no fences.',
    '',
    'Rules:',
    `- Only include events whose start datetime is between ${todayIso} and ${plus14Iso}.`,
    '- If start time is missing, use 20:00 local time.',
    `- The page's local timezone is ${tz}. Convert all times to UTC ISO 8601.`,
    '- Skip events with no title or no parseable date.',
    `- venue: use the venue name from the page; if not present, fall back to "${defaultVenue}".`,
    `- url: prefer a direct event-detail URL from the page; fall back to "${pageUrl}".`,
    '- description: <= 280 chars, plain text, no HTML.',
    '- genre: best guess from text ("rock", "indie", "comedy", "theatre", etc.) or "" if unsure.',
    '- price: free-form text exactly as it appears, or "" if not stated.',
    `- City is ${city}.`,
    '',
    'HTML:',
    html,
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/${GENERATE_MODEL}:generateContent`;
  const response = await fetchWithBackoff('extract', url, {
    method: 'POST',
    headers: geminiHeaders(apiKey),
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              startUtc: { type: 'STRING' },
              endUtc: { type: 'STRING' },
              venue: { type: 'STRING' },
              url: { type: 'STRING' },
              description: { type: 'STRING' },
              price: { type: 'STRING' },
              genre: { type: 'STRING' },
              imageUrl: { type: 'STRING' },
            },
            required: ['title', 'startUtc', 'venue'],
          },
        },
      },
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    if (response.status === 429) {
      throw new Error('rate limited, try again later');
    }
    throw new Error(sanitizeErrorMessage(`Gemini extraction failed (${response.status}): ${body}`, apiKey));
  }

  const payload = await response.json();
  const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!text) {
    return [];
  }

  try {
    const parsed = JSON.parse(text) as ExtractedEvent[];
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed;
  } catch {
    return [];
  }
}

function buildEmbeddingText(event: Pick<Event, 'title' | 'venue' | 'city' | 'description' | 'genre'>): string {
  const description = event.description?.trim();
  const genre = event.genre?.trim();
  return `${event.title} — ${event.venue}, ${event.city}. ${description || ''} Genre: ${genre || ''}.`;
}

async function batchEmbedTexts(apiKey: string, texts: string[], taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY') {
  const url = `https://generativelanguage.googleapis.com/v1beta/${EMBED_MODEL}:batchEmbedContents`;
  const response = await fetchWithBackoff('embed', url, {
    method: 'POST',
    headers: geminiHeaders(apiKey),
    body: JSON.stringify({
      requests: texts.map((text) => ({
        model: EMBED_MODEL,
        content: { parts: [{ text }] },
        taskType,
        outputDimensionality: EMBED_DIM,
      })),
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    if (response.status === 429) {
      throw new Error('rate limited, try again later');
    }
    throw new Error(sanitizeErrorMessage(`Gemini embedding failed (${response.status}): ${body}`, apiKey));
  }

  const payload = (await response.json()) as EmbedResponse;
  return payload.embeddings?.map((item) => item.values ?? []) ?? [];
}

export async function embedEventDocuments(apiKey: string, events: Event[]): Promise<Event[]> {
  const chunkSize = 100;
  const updated: Event[] = [];

  for (let index = 0; index < events.length; index += chunkSize) {
    const chunk = events.slice(index, index + chunkSize);
    const texts = chunk.map((event) => buildEmbeddingText(event));
    const vectors = await batchEmbedTexts(apiKey, texts, 'RETRIEVAL_DOCUMENT');

    for (let i = 0; i < chunk.length; i += 1) {
      const event = chunk[i];
      if (!event) {
        continue;
      }

      const embedding = vectors[i] ?? [];
      updated.push({
        ...event,
        embedding,
        embeddedAt: Date.now(),
      });
    }
  }

  return updated;
}

export async function embedSearchQuery(apiKey: string, query: string): Promise<number[]> {
  const trimmed = query.trim().toLowerCase();
  const cached = queryEmbeddingCache.get(trimmed);

  if (cached && cached.expiresAt > Date.now()) {
    return cached.embedding;
  }

  const vectors = await batchEmbedTexts(apiKey, [trimmed], 'RETRIEVAL_QUERY');
  const embedding = vectors[0] ?? [];

  queryEmbeddingCache.set(trimmed, {
    embedding,
    expiresAt: Date.now() + 5 * 60_000,
  });

  return embedding;
}

export function getEventEmbeddingText(event: Event): string {
  return buildEmbeddingText(event);
}

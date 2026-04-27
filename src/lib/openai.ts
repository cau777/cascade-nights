import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type { City, Event } from '../types';

const EXTRACT_MODEL = 'gpt-5.4-nano';
const EMBED_MODEL = 'text-embedding-3-small';
const EMBED_DIM = 768;
const OPENAI_REQUEST_SPACING_MS = 1200;

interface EmbedResponse {
  data?: Array<{
    embedding?: number[];
  }>;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

interface StructuredExtractedEvents {
  events?: ExtractedEvent[];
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

interface HttpResult {
  status: number;
  ok: boolean;
  bodyText: string;
  headers: Record<string, string>;
}

const queryEmbeddingCache = new Map<string, { expiresAt: number; embedding: number[] }>();
let nextOpenAiRequestAt = 0;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function parseRetryAfterMs(value: string | null | undefined): number | null {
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

async function waitForOpenAiSlot() {
  const now = Date.now();
  if (now < nextOpenAiRequestAt) {
    await wait(nextOpenAiRequestAt - now);
  }
}

function reserveNextOpenAiSlot() {
  nextOpenAiRequestAt = Date.now() + OPENAI_REQUEST_SPACING_MS;
}

function logFinalError(scope: string, message: string) {
  console.error(`[openai] ${scope}: ${message}`);
}

function logInfo(scope: string, message: string, meta?: Record<string, unknown>) {
  if (meta) {
    console.info(`[openai] ${scope}: ${message}`, meta);
    return;
  }
  console.info(`[openai] ${scope}: ${message}`);
}

function summarizeHttpError(bodyText: string): string {
  if (!bodyText) {
    return 'empty response body';
  }

  try {
    const parsed = JSON.parse(bodyText) as {
      error?: { message?: string; type?: string; code?: string };
    };
    const message = parsed.error?.message;
    const type = parsed.error?.type;
    const code = parsed.error?.code;

    if (message || type || code) {
      return [message, type, code].filter(Boolean).join(' | ').slice(0, 280);
    }
  } catch {
    // Ignore JSON parse errors; fall back to raw body text.
  }

  return bodyText.replace(/\s+/g, ' ').slice(0, 280);
}

function sanitizeErrorMessage(message: string, apiKey: string): string {
  if (!apiKey) {
    return message;
  }
  return message.replaceAll(apiKey, '***');
}

function openAiHeaders(apiKey: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
}

function toBodyText(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }

  if (value == null) {
    return '';
  }

  return JSON.stringify(value);
}

function normalizeHeaderRecord(headers: unknown): Record<string, string> {
  if (!headers || typeof headers !== 'object') {
    return {};
  }

  return Object.fromEntries(
    Object.entries(headers as Record<string, unknown>).map(([key, value]) => [
      key.toLowerCase(),
      typeof value === 'string' ? value : String(value),
    ]),
  );
}

async function openAiPost(apiKey: string, body: Record<string, unknown>): Promise<HttpResult> {
  const url = 'https://api.openai.com/v1/chat/completions';

  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.request({
      url,
      method: 'POST',
      headers: openAiHeaders(apiKey),
      data: body,
      responseType: 'text',
    });

    return {
      status: response.status,
      ok: response.status >= 200 && response.status < 300,
      bodyText: toBodyText(response.data),
      headers: normalizeHeaderRecord(response.headers),
    };
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: openAiHeaders(apiKey),
    body: JSON.stringify(body),
  });
  const bodyText = await response.text();

  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });

  return {
    status: response.status,
    ok: response.ok,
    bodyText,
    headers,
  };
}

interface ExtractRequestOptions {
  scope: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  useSchema: boolean;
}

async function postExtractRequest({
  scope,
  apiKey,
  model,
  systemPrompt,
  userPrompt,
  useSchema,
}: ExtractRequestOptions): Promise<HttpResult> {
  logInfo(scope, 'request-start', {
    model,
    useSchema,
    systemPromptChars: systemPrompt.length,
    userPromptChars: userPrompt.length,
  });

  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.1,
  };

  if (useSchema) {
    body.response_format = {
      type: 'json_schema',
      json_schema: {
        name: 'extracted_events',
        strict: true,
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            events: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  title: { type: 'string', minLength: 1 },
                  startUtc: { type: 'string', minLength: 1 },
                  endUtc: { type: ['string', 'null'] },
                  venue: { type: 'string', minLength: 1 },
                  url: { type: ['string', 'null'] },
                  description: { type: ['string', 'null'] },
                  price: { type: ['string', 'null'] },
                  genre: { type: ['string', 'null'] },
                  imageUrl: { type: ['string', 'null'] },
                },
                required: [
                  'title',
                  'startUtc',
                  'endUtc',
                  'venue',
                  'url',
                  'description',
                  'price',
                  'genre',
                  'imageUrl',
                ],
              },
            },
          },
          required: ['events'],
        },
      },
    };
  }

  const response = await requestWithBackoff(scope, () => openAiPost(apiKey, body));
  logInfo(scope, 'request-end', {
    status: response.status,
    ok: response.ok,
    responseChars: response.bodyText.length,
  });
  return response;
}

async function openAiEmbeddingsPost(apiKey: string, body: Record<string, unknown>): Promise<HttpResult> {
  const url = 'https://api.openai.com/v1/embeddings';

  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.request({
      url,
      method: 'POST',
      headers: openAiHeaders(apiKey),
      data: body,
      responseType: 'text',
    });

    return {
      status: response.status,
      ok: response.status >= 200 && response.status < 300,
      bodyText: toBodyText(response.data),
      headers: normalizeHeaderRecord(response.headers),
    };
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: openAiHeaders(apiKey),
    body: JSON.stringify(body),
  });
  const bodyText = await response.text();

  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });

  return {
    status: response.status,
    ok: response.ok,
    bodyText,
    headers,
  };
}

async function requestWithBackoff(
  scope: string,
  request: () => Promise<HttpResult>,
  retries = 3,
): Promise<HttpResult> {
  let delay = 2000;
  let lastResponse: HttpResult | null = null;
  let lastThrown: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      logInfo(scope, 'attempt-start', { attempt: attempt + 1, maxAttempts: retries + 1 });
      await waitForOpenAiSlot();
      const response = await request();
      reserveNextOpenAiSlot();
      lastResponse = response;

      if (response.ok) {
        logInfo(scope, 'attempt-ok', { attempt: attempt + 1, status: response.status });
        return response;
      }

      const retriable = [408, 409, 429, 500, 502, 503, 504].includes(response.status);
      if (!retriable || attempt === retries) {
        const details = summarizeHttpError(response.bodyText);
        logFinalError(scope, `HTTP ${response.status} after ${attempt + 1} attempt(s) • ${details}`);
        return response;
      }

      const retryAfterMs = parseRetryAfterMs(response.headers['retry-after']);
      const jitter = Math.floor(Math.random() * 600);
      const sleepMs = retryAfterMs ?? delay + jitter;
      logInfo(scope, 'attempt-retry', {
        attempt: attempt + 1,
        status: response.status,
        sleepMs,
        reason: summarizeHttpError(response.bodyText),
      });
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
      logInfo(scope, 'attempt-threw-retry', {
        attempt: attempt + 1,
        error: error instanceof Error ? error.message : String(error),
        sleepMs: delay + jitter,
      });
      await wait(delay + jitter);
      delay *= 2;
    }
  }

  if (lastResponse) {
    return lastResponse;
  }

  throw (lastThrown as Error);
}

export async function testOpenAiApiKey(apiKey: string): Promise<void> {
  const response = await requestWithBackoff(
    'test-key',
    () =>
      openAiEmbeddingsPost(apiKey, {
        model: EMBED_MODEL,
        input: 'ok',
        encoding_format: 'float',
        dimensions: EMBED_DIM,
      }),
    1,
  );

  if (!response.ok) {
    throw new Error(`${response.status}: OpenAI API test failed`);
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
  logInfo('extract', 'start', {
    city,
    defaultVenue,
    pageUrl,
    htmlChars: html.length,
  });

  const now = new Date();
  const plus14 = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  const todayIso = now.toISOString();
  const plus14Iso = plus14.toISOString();

  const systemPrompt = [
    'You extract upcoming events from venue/listings content converted from HTML into markdown-like text.',
    'Return ONLY JSON that matches the required schema.',
    'Do not include prose or markdown.',
  ].join(' ');

  const userPrompt = [
    'Rules:',
    `- Only include events whose start datetime is between ${todayIso} and ${plus14Iso}.`,
    '- If start time is missing, use 20:00 local time.',
    `- The page local timezone is ${tz}. Convert all output times to UTC ISO 8601.`,
    '- Skip events with no title or no parseable date.',
    '- Never output empty strings for title, startUtc, or venue.',
    `- venue: use venue from page; fallback to "${defaultVenue}".`,
    `- url: use direct event URL when possible; fallback to "${pageUrl}".`,
    '- description: <= 280 chars, plain text.',
    '- genre: best guess, or empty string if unknown.',
    '- price: exact page text if present, else empty string.',
    '- imageUrl: include an absolute image URL when an event card/poster image is available; else empty string.',
    `- City is ${city}.`,
    '',
    'Content:',
    html,
  ].join('\n');

  const structuredResponse = await postExtractRequest({
    scope: 'extract-structured',
    apiKey,
    model: EXTRACT_MODEL,
    systemPrompt,
    userPrompt,
    useSchema: true,
  });
  const response =
    structuredResponse.status === 400
      ? await postExtractRequest({
          scope: 'extract-fallback',
          apiKey,
          model: EXTRACT_MODEL,
          systemPrompt,
          userPrompt: `${userPrompt}\n\nReturn only a valid JSON array.`,
          useSchema: false,
        })
      : structuredResponse;

  if (structuredResponse.status === 400) {
    logInfo('extract', 'schema-fallback-triggered', {
      reason: summarizeHttpError(structuredResponse.bodyText),
    });
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error('rate limited, try again later');
    }
    throw new Error(
      sanitizeErrorMessage(
        `OpenAI extraction failed (${response.status}): ${summarizeHttpError(response.bodyText)}`,
        apiKey,
      ),
    );
  }

  let payload: ChatCompletionResponse;
  try {
    payload = JSON.parse(response.bodyText) as ChatCompletionResponse;
  } catch {
    return [];
  }

  const text = payload.choices?.[0]?.message?.content;

  if (!text) {
    logInfo('extract', 'empty-model-content');
    return [];
  }

  try {
    const parsed = JSON.parse(text) as ExtractedEvent[] | StructuredExtractedEvents;
    if (Array.isArray(parsed)) {
      logInfo('extract', 'parsed-array', { eventCount: parsed.length });
      return parsed;
    }

    if (parsed && Array.isArray(parsed.events)) {
      logInfo('extract', 'parsed-object', { eventCount: parsed.events.length });
      return parsed.events;
    }

    logInfo('extract', 'parsed-unknown-shape', { contentPreview: text.slice(0, 200) });
    return [];
  } catch {
    logInfo('extract', 'json-parse-failed', { contentPreview: text.slice(0, 200) });
    return [];
  }
}

function buildEmbeddingText(event: Pick<Event, 'title' | 'venue' | 'city' | 'description' | 'genre'>): string {
  const description = event.description?.trim();
  const genre = event.genre?.trim();
  return `${event.title} — ${event.venue}, ${event.city}. ${description || ''} Genre: ${genre || ''}.`;
}

async function batchEmbedTexts(apiKey: string, texts: string[]) {
  const response = await requestWithBackoff('embed', () =>
    openAiEmbeddingsPost(apiKey, {
      model: EMBED_MODEL,
      input: texts,
      encoding_format: 'float',
      dimensions: EMBED_DIM,
    }),
  );

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error('rate limited, try again later');
    }
    throw new Error(
      sanitizeErrorMessage(`OpenAI embedding failed (${response.status}): ${response.bodyText}`, apiKey),
    );
  }

  let payload: EmbedResponse;
  try {
    payload = JSON.parse(response.bodyText) as EmbedResponse;
  } catch {
    throw new Error('OpenAI embedding response was not valid JSON');
  }

  return payload.data?.map((item) => item.embedding ?? []) ?? [];
}

export async function embedEventDocuments(apiKey: string, events: Event[]): Promise<Event[]> {
  const chunkSize = 100;
  const updated: Event[] = [];

  for (let index = 0; index < events.length; index += chunkSize) {
    const chunk = events.slice(index, index + chunkSize);
    const texts = chunk.map((event) => buildEmbeddingText(event));
    const vectors = await batchEmbedTexts(apiKey, texts);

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

  const vectors = await batchEmbedTexts(apiKey, [trimmed]);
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

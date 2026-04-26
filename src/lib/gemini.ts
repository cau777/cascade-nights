import type { Event } from '../types';

const GENERATE_MODEL = 'models/gemini-2.5-flash';
const EMBED_MODEL = 'models/gemini-embedding-001';
const EMBED_DIM = 768;

interface EmbedResponse {
  embeddings?: Array<{
    values?: number[];
  }>;
}

const queryEmbeddingCache = new Map<string, { expiresAt: number; embedding: number[] }>();

async function fetchWithBackoff(url: string, init: RequestInit, retries = 3): Promise<Response> {
  let delay = 2000;
  let lastResponse: Response | null = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const response = await fetch(url, init);
    lastResponse = response;

    if (response.ok) {
      return response;
    }

    if (![429, 500, 502, 503, 504].includes(response.status) || attempt === retries) {
      return response;
    }

    await new Promise((resolve) => window.setTimeout(resolve, delay));
    delay *= 2;
  }

  return lastResponse as Response;
}

function sanitizeErrorMessage(message: string, apiKey: string): string {
  return message.replaceAll(apiKey, '***');
}

export async function testGeminiApiKey(apiKey: string): Promise<void> {
  const url = `https://generativelanguage.googleapis.com/v1beta/${GENERATE_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetchWithBackoff(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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

function buildEmbeddingText(event: Pick<Event, 'title' | 'venue' | 'city' | 'description' | 'genre'>): string {
  const description = event.description?.trim();
  const genre = event.genre?.trim();
  return `${event.title} — ${event.venue}, ${event.city}. ${description || ''} Genre: ${genre || ''}.`;
}

async function batchEmbedTexts(apiKey: string, texts: string[], taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY') {
  const url = `https://generativelanguage.googleapis.com/v1beta/${EMBED_MODEL}:batchEmbedContents?key=${encodeURIComponent(apiKey)}`;
  const response = await fetchWithBackoff(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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

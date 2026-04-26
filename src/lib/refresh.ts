import { WINDOW_DAYS } from '../config/constants';
import { SOURCES } from '../config/sources';
import { db } from './db';
import { dedupeEvents } from './dedupe';
import { extractRawEventsFromHtml } from './extractor';
import { embedEventDocuments, getEventEmbeddingText } from './gemini';
import { normalizeRawEvents } from './normalize';
import { fetchViaProxy } from './proxy';
import { loadSettings, saveSettings } from './settings';
import { fetchTicketmasterEvents, sanitizeTicketmasterErrorMessage } from './ticketmaster';
import { dayjs } from './time';
import type { Event, RawEvent, RefreshReport, Settings, SourceDef, SourceRunResult } from '../types';

interface RefreshOptions {
  settings: Settings;
  onSourceUpdate?: (result: SourceRunResult) => void;
}

class SourceStageError extends Error {
  stage: 'fetch' | 'extract' | 'normalize';

  constructor(stage: 'fetch' | 'extract' | 'normalize', message: string) {
    super(message);
    this.stage = stage;
  }
}

function runWithConcurrency<T>(items: T[], concurrency: number, worker: (item: T) => Promise<void>) {
  let cursor = 0;
  const runners = new Array(Math.min(concurrency, items.length)).fill(0).map(async () => {
    while (cursor < items.length) {
      const current = items[cursor];
      cursor += 1;
      if (!current) {
        return;
      }
      await worker(current);
    }
  });

  return Promise.all(runners);
}

function createSemaphore(limit: number) {
  let active = 0;
  const queue: Array<() => void> = [];

  const acquire = async () => {
    if (active < limit) {
      active += 1;
      return;
    }

    await new Promise<void>((resolve) => {
      queue.push(resolve);
    });

    active += 1;
  };

  const release = () => {
    active = Math.max(0, active - 1);
    const next = queue.shift();
    if (next) {
      next();
    }
  };

  return {
    async run<T>(task: () => Promise<T>): Promise<T> {
      await acquire();
      try {
        return await task();
      } finally {
        release();
      }
    },
  };
}

function inRefreshWindow(startUtc: string): boolean {
  const now = dayjs().utc().startOf('day');
  const end = now.add(WINDOW_DAYS, 'day').endOf('day');
  const value = dayjs(startUtc).utc();
  return value.isAfter(now.subtract(1, 'millisecond')) && value.isBefore(end.add(1, 'millisecond'));
}

function sanitizeError(error: unknown, settings: Settings): string {
  const text = error instanceof Error ? error.message : String(error);
  return text
    .replaceAll(settings.geminiApiKey || '', '***')
    .replaceAll(settings.ticketmasterApiKey || '', '***');
}

function createSourceResult(source: SourceDef): SourceRunResult {
  return {
    sourceId: source.id,
    sourceName: source.name,
    city: source.city,
    kind: source.kind,
    url: source.url,
    startedAt: Date.now(),
    durationMs: 0,
    ok: false,
  };
}

function getEnabledSources(settings: Settings): SourceDef[] {
  return SOURCES.filter(
    (source) =>
      settings.enabledSourceIds.includes(source.id) && settings.enabledCities.includes(source.city),
  );
}

function isEventChanged(existing: Event, next: Event): boolean {
  return (
    existing.title !== next.title ||
    existing.startUtc !== next.startUtc ||
    existing.venue !== next.venue ||
    existing.description !== next.description ||
    existing.url !== next.url ||
    existing.genre !== next.genre ||
    existing.price !== next.price ||
    existing.imageUrl !== next.imageUrl ||
    existing.sources.join('|') !== next.sources.join('|')
  );
}

function reuseEmbedding(existing: Event | undefined, event: Event): Event {
  if (!existing?.embedding || existing.embedding.length === 0) {
    return event;
  }

  if (getEventEmbeddingText(existing) !== getEventEmbeddingText(event)) {
    return event;
  }

  return {
    ...event,
    embedding: existing.embedding,
    embeddedAt: existing.embeddedAt,
  };
}

async function fetchSourceRawEvents(
  source: SourceDef,
  settings: Settings,
  result: SourceRunResult,
  extractionSemaphore: ReturnType<typeof createSemaphore>,
): Promise<RawEvent[]> {
  if (source.kind === 'ticketmaster') {
    if (!settings.ticketmasterApiKey) {
      throw new SourceStageError('fetch', 'no Ticketmaster API key set');
    }

    try {
      const fetched = await fetchTicketmasterEvents(source, settings.ticketmasterApiKey, settings.proxies);
      result.httpStatus = fetched.status;
      result.proxyUsed = fetched.proxyUsed;
      result.proxyAttempts = fetched.proxyAttempts;
      result.rawBytes = JSON.stringify(fetched.rawEvents).length;
      return fetched.rawEvents;
    } catch (error) {
      const message = sanitizeTicketmasterErrorMessage(
        error instanceof Error ? error.message : String(error),
        settings.ticketmasterApiKey,
      );
      throw new SourceStageError('fetch', message);
    }
  }

  if (!settings.geminiApiKey) {
    throw new SourceStageError('extract', 'no Gemini API key set');
  }

  let fetchedHtml: Awaited<ReturnType<typeof fetchViaProxy>>;
  try {
    fetchedHtml = await fetchViaProxy(source.url, {
      proxies: settings.proxies,
      minBodyLength: 200,
      redactions: [settings.geminiApiKey, settings.ticketmasterApiKey],
    });
  } catch (error) {
    throw new SourceStageError('fetch', error instanceof Error ? error.message : String(error));
  }

  result.httpStatus = fetchedHtml.status;
  result.proxyUsed = fetchedHtml.proxy;
  result.proxyAttempts = fetchedHtml.attempts;
  result.rawBytes = fetchedHtml.text.length;

  try {
    const extracted = await extractionSemaphore.run(() =>
      extractRawEventsFromHtml(source, fetchedHtml.text, settings.geminiApiKey),
    );
    result.extractorTokensIn = extracted.tokensIn;
    result.extractorTokensOut = extracted.tokensOut;
    return extracted.events;
  } catch (error) {
    throw new SourceStageError('extract', error instanceof Error ? error.message : String(error));
  }
}

function jitterDelay() {
  const delay = Math.floor(Math.random() * 100);
  return new Promise((resolve) => window.setTimeout(resolve, delay));
}

export async function runRefresh({ settings, onSourceUpdate }: RefreshOptions): Promise<RefreshReport> {
  const start = Date.now();
  const enabledSources = getEnabledSources(settings);
  const extractionSemaphore = createSemaphore(1);

  const sourceResults: SourceRunResult[] = [];
  const allRawEvents: RawEvent[] = [];

  await runWithConcurrency(enabledSources, 4, async (source) => {
    await jitterDelay();

    const result = createSourceResult(source);
    sourceResults.push(result);

    try {
      const rawEvents = await fetchSourceRawEvents(source, settings, result, extractionSemaphore);
      result.rawEvents = rawEvents.length;

      const filtered = rawEvents.filter((event) => inRefreshWindow(event.startUtc));
      result.filteredEvents = filtered.length;
      result.ok = true;
      allRawEvents.push(...filtered);
    } catch (error) {
      result.ok = false;
      result.errorStage = error instanceof SourceStageError ? error.stage : 'fetch';
      result.errorMessage = sanitizeError(error, settings);
    }

    result.durationMs = Date.now() - result.startedAt;
    onSourceUpdate?.(result);
  });

  const normalized = normalizeRawEvents(allRawEvents);
  const deduped = dedupeEvents(normalized);

  const currentEvents = await db.events.toArray();
  const currentMap = new Map(currentEvents.map((event) => [event.id, event]));
  const nextEvents = deduped.map((event) => reuseEmbedding(currentMap.get(event.id), event));
  const nextMap = new Map(nextEvents.map((event) => [event.id, event]));

  const toInsert: Event[] = [];
  const toUpdate: Event[] = [];
  const toDelete: string[] = [];

  for (const event of nextEvents) {
    const existing = currentMap.get(event.id);
    if (!existing) {
      toInsert.push(event);
      continue;
    }

    if (isEventChanged(existing, event)) {
      toUpdate.push({ ...existing, ...event });
    }
  }

  for (const existing of currentEvents) {
    if (!nextMap.has(existing.id) || !inRefreshWindow(existing.startUtc)) {
      toDelete.push(existing.id);
    }
  }

  await db.transaction('rw', db.events, async () => {
    if (toInsert.length > 0) {
      await db.events.bulkPut(toInsert);
    }

    if (toUpdate.length > 0) {
      await db.events.bulkPut(toUpdate);
    }

    if (toDelete.length > 0) {
      await db.events.bulkDelete(toDelete);
    }
  });

  const needsEmbedding = [...toInsert, ...toUpdate].filter(
    (event) => !Array.isArray(event.embedding) || event.embedding.length === 0,
  );

  let embeddedNew = 0;
  if (settings.geminiApiKey && needsEmbedding.length > 0) {
    try {
      const embeddedEvents = await embedEventDocuments(settings.geminiApiKey, needsEmbedding);
      embeddedNew = embeddedEvents.length;
      await db.events.bulkPut(embeddedEvents);
    } catch {
      embeddedNew = 0;
    }
  }

  const end = Date.now();

  const report: RefreshReport = {
    id: new Date(start).toISOString(),
    startedAt: start,
    finishedAt: end,
    durationMs: end - start,
    sources: sourceResults.sort((a, b) => a.sourceName.localeCompare(b.sourceName)),
    totals: {
      sourcesAttempted: enabledSources.length,
      sourcesOk: sourceResults.filter((result) => result.ok).length,
      rawEvents: sourceResults.reduce((sum, result) => sum + (result.rawEvents ?? 0), 0),
      afterDedupe: nextEvents.length,
      inserted: toInsert.length,
      updated: toUpdate.length,
      deleted: toDelete.length,
      embeddedNew,
    },
  };

  await db.reports.put(report);
  const reports = await db.reports.orderBy('startedAt').toArray();
  if (reports.length > 10) {
    const oldIds = reports.slice(0, reports.length - 10).map((item) => item.id);
    await db.reports.bulkDelete(oldIds);
  }

  const updatedSettings = { ...loadSettings(), lastRefreshAt: end };
  saveSettings(updatedSettings);

  return report;
}

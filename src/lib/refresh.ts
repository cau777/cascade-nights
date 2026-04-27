import { WINDOW_DAYS } from '../config/constants';
import { SOURCES } from '../config/sources';
import { db } from './db';
import { dedupeEvents } from './dedupe';
import { extractRawEventsFromHtml } from './extractor';
import { embedEventDocuments, getEventEmbeddingText } from './openai';
import { normalizeRawEvents } from './normalize';
import { fetchPage } from './proxy';
import { renderPage } from './render';
import { loadSettings, saveSettings } from './settings';
import { fetchTicketmasterEvents, sanitizeTicketmasterErrorMessage } from './ticketmaster';
import { dayjs } from './time';
import type { Event, RawEvent, RefreshReport, Settings, SourceDef, SourceRunResult } from '../types';

interface RefreshOptions {
  settings: Settings;
  onSourceUpdate?: (result: SourceRunResult) => void;
}

function logInfo(message: string, meta?: Record<string, unknown>) {
  if (meta) {
    console.info(`[refresh] ${message}`, meta);
    return;
  }
  console.info(`[refresh] ${message}`);
}

function sourceLabel(source: Pick<SourceDef, 'id' | 'name' | 'city' | 'kind'>): string {
  return `${source.id} (${source.city}/${source.kind}) "${source.name}"`;
}

function hashString(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash +=
      (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return (hash >>> 0).toString(16);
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
  return [settings.openaiApiKey, settings.ticketmasterApiKey]
    .filter((value): value is string => Boolean(value))
    .reduce((acc, secret) => acc.replaceAll(secret, '***'), text);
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
  logInfo(`source:start ${sourceLabel(source)}`, {
    renderMode: source.renderMode,
    url: source.url,
  });

  if (source.kind === 'ticketmaster') {
    if (!settings.ticketmasterApiKey) {
      throw new SourceStageError('fetch', 'no Ticketmaster API key set');
    }

    try {
      const fetched = await fetchTicketmasterEvents(source, settings.ticketmasterApiKey);
      result.httpStatus = fetched.status;
      result.rawBytes = JSON.stringify(fetched.rawEvents).length;
      logInfo(`source:ticketmaster-fetched ${sourceLabel(source)}`, {
        status: fetched.status,
        rawEvents: fetched.rawEvents.length,
      });
      return fetched.rawEvents;
    } catch (error) {
      const message = sanitizeTicketmasterErrorMessage(
        error instanceof Error ? error.message : String(error),
        settings.ticketmasterApiKey,
      );
      throw new SourceStageError('fetch', message);
    }
  }

  if (!settings.openaiApiKey) {
    throw new SourceStageError('extract', 'no OpenAI API key set');
  }

  let fetchedHtml: Awaited<ReturnType<typeof fetchPage>>;
  try {
    const fetchStart = Date.now();
    fetchedHtml =
      source.renderMode === 'spa'
        ? await renderPage(source.url, { settleMs: source.settleMs })
        : await fetchPage(source.url);
    logInfo(`source:fetched-html ${sourceLabel(source)}`, {
      status: fetchedHtml.status,
      bytes: fetchedHtml.bytes,
      durationMs: Date.now() - fetchStart,
      renderMode: source.renderMode,
    });
  } catch (error) {
    throw new SourceStageError('fetch', error instanceof Error ? error.message : String(error));
  }

  result.httpStatus = fetchedHtml.status;
  result.rawBytes = fetchedHtml.bytes;
  const contentHash = hashString(fetchedHtml.body);

  if (fetchedHtml.status >= 200 && fetchedHtml.status < 300) {
    const cached = await db.sourceCache.get(source.id);
    if (cached && cached.contentHash === contentHash) {
      result.extractorTokensIn = cached.tokensIn;
      result.extractorTokensOut = cached.tokensOut;
      logInfo(`source:cache-hit ${sourceLabel(source)}`, {
        rawEvents: cached.rawEvents.length,
        hash: contentHash,
      });
      return cached.rawEvents;
    }
  }

  try {
    const extractStart = Date.now();
    const extracted = await extractionSemaphore.run(() =>
      extractRawEventsFromHtml(source, fetchedHtml.body, settings.openaiApiKey),
    );
    result.extractorTokensIn = extracted.tokensIn;
    result.extractorTokensOut = extracted.tokensOut;
    logInfo(`source:extracted ${sourceLabel(source)}`, {
      extractedEvents: extracted.events.length,
      tokensIn: extracted.tokensIn,
      tokensOut: extracted.tokensOut,
      durationMs: Date.now() - extractStart,
    });

    if (fetchedHtml.status >= 200 && fetchedHtml.status < 300) {
      await db.sourceCache.put({
        sourceId: source.id,
        contentHash,
        rawEvents: extracted.events,
        tokensIn: extracted.tokensIn,
        tokensOut: extracted.tokensOut,
        updatedAt: Date.now(),
      });
      logInfo(`source:cache-store ${sourceLabel(source)}`, {
        rawEvents: extracted.events.length,
        hash: contentHash,
      });
    }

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
  const refreshId = new Date(start).toISOString();
  const enabledSources = getEnabledSources(settings);
  const extractionSemaphore = createSemaphore(2);
  logInfo('run:start', {
    refreshId,
    enabledSources: enabledSources.length,
    enabledSourceIds: enabledSources.map((source) => source.id),
    enabledCities: settings.enabledCities,
  });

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
      logInfo(`source:ok ${sourceLabel(source)}`, {
        rawEvents: result.rawEvents,
        filteredEvents: result.filteredEvents,
      });
    } catch (error) {
      result.ok = false;
      result.errorStage = error instanceof SourceStageError ? error.stage : 'fetch';
      result.errorMessage = sanitizeError(error, settings);
      logInfo(`source:failed ${sourceLabel(source)}`, {
        stage: result.errorStage,
        error: result.errorMessage,
      });
    }

    result.durationMs = Date.now() - result.startedAt;
    logInfo(`source:done ${sourceLabel(source)}`, {
      durationMs: result.durationMs,
      ok: result.ok,
      httpStatus: result.httpStatus,
      rawBytes: result.rawBytes,
      rawEvents: result.rawEvents,
      filteredEvents: result.filteredEvents,
    });
    onSourceUpdate?.(result);
  });

  logInfo('run:normalize-start', { rawEventCount: allRawEvents.length });
  const normalized = normalizeRawEvents(allRawEvents);
  const deduped = dedupeEvents(normalized);
  logInfo('run:normalize-dedupe-done', {
    normalizedCount: normalized.length,
    dedupedCount: deduped.length,
  });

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

  logInfo('run:db-diff', {
    currentCount: currentEvents.length,
    nextCount: nextEvents.length,
    toInsert: toInsert.length,
    toUpdate: toUpdate.length,
    toDelete: toDelete.length,
  });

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
  logInfo('run:embedding-check', {
    hasOpenAiKey: Boolean(settings.openaiApiKey),
    needsEmbedding: needsEmbedding.length,
  });
  if (settings.openaiApiKey && needsEmbedding.length > 0) {
    try {
      const embeddedEvents = await embedEventDocuments(settings.openaiApiKey, needsEmbedding);
      embeddedNew = embeddedEvents.length;
      await db.events.bulkPut(embeddedEvents);
      logInfo('run:embedding-success', { embeddedNew });
    } catch {
      embeddedNew = 0;
      logInfo('run:embedding-failed');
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

  logInfo('run:done', {
    refreshId,
    durationMs: end - start,
    sourcesAttempted: report.totals.sourcesAttempted,
    sourcesOk: report.totals.sourcesOk,
    rawEvents: report.totals.rawEvents,
    afterDedupe: report.totals.afterDedupe,
    inserted: report.totals.inserted,
    updated: report.totals.updated,
    deleted: report.totals.deleted,
    embeddedNew: report.totals.embeddedNew,
  });

  return report;
}

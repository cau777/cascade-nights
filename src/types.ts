export type City = 'vancouver' | 'seattle';

export type SourceKind = 'ticketmaster' | 'venue_html' | 'listing_html';

export interface SourceDef {
  id: string;
  city: City;
  name: string;
  kind: SourceKind;
  url: string;
  renderMode: 'static' | 'spa';
  settleMs?: number;
  enabledByDefault: boolean;
}

export interface RawEvent {
  sourceId: string;
  title: string;
  startUtc: string;
  endUtc?: string;
  venue: string;
  city: City;
  url?: string;
  description?: string;
  price?: string;
  genre?: string;
  imageUrl?: string;
}

export interface Event extends RawEvent {
  id: string;
  sources: string[];
  embedding?: number[];
  embeddedAt?: number;
}

export interface Settings {
  openaiApiKey: string;
  ticketmasterApiKey: string;
  enabledCities: City[];
  enabledSourceIds: string[];
  lastRefreshAt: number | null;
}

export interface TrackedRecord {
  eventId: string;
  trackedAt: number;
}

export interface SourceRunResult {
  sourceId: string;
  sourceName: string;
  city: City;
  kind: SourceKind;
  url: string;
  startedAt: number;
  durationMs: number;
  httpStatus?: number;
  rawBytes?: number;
  rawEvents?: number;
  filteredEvents?: number;
  extractorTokensIn?: number;
  extractorTokensOut?: number;
  ok: boolean;
  errorStage?: 'fetch' | 'extract' | 'normalize';
  errorMessage?: string;
}

export interface RefreshReport {
  id: string;
  startedAt: number;
  finishedAt: number;
  durationMs: number;
  sources: SourceRunResult[];
  totals: {
    sourcesAttempted: number;
    sourcesOk: number;
    rawEvents: number;
    afterDedupe: number;
    inserted: number;
    updated: number;
    deleted: number;
    embeddedNew: number;
  };
}

export interface LiveRefreshRun {
  id: string;
  startedAt: number;
  sources: SourceRunResult[];
}

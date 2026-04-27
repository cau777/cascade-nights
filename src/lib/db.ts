import Dexie, { type Table } from 'dexie';
import type { Event, RawEvent, RefreshReport, TrackedRecord } from '../types';

export interface SourceExtractionCache {
  sourceId: string;
  contentHash: string;
  rawEvents: RawEvent[];
  tokensIn: number;
  tokensOut: number;
  updatedAt: number;
}

class EventAggregatorDb extends Dexie {
  events!: Table<Event, string>;
  tracked!: Table<TrackedRecord, string>;
  reports!: Table<RefreshReport, string>;
  sourceCache!: Table<SourceExtractionCache, string>;

  constructor() {
    super('cascade-nights.db.v1');

    this.version(1).stores({
      events: 'id, city, startUtc, *sources',
      tracked: 'eventId, trackedAt',
      reports: 'id, startedAt',
    });

    this.version(2).stores({
      events: 'id, city, startUtc, *sources',
      tracked: 'eventId, trackedAt',
      reports: 'id, startedAt',
      sourceCache: 'sourceId, updatedAt',
    });
  }
}

export const db = new EventAggregatorDb();

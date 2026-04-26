import Dexie, { type Table } from 'dexie';
import type { Event, RefreshReport, TrackedRecord } from '../types';

class EventAggregatorDb extends Dexie {
  events!: Table<Event, string>;
  tracked!: Table<TrackedRecord, string>;
  reports!: Table<RefreshReport, string>;

  constructor() {
    super('cascade-nights.db.v1');

    this.version(1).stores({
      events: 'id, city, startUtc, *sources',
      tracked: 'eventId, trackedAt',
      reports: 'id, startedAt',
    });
  }
}

export const db = new EventAggregatorDb();

import type { Event } from '../types';

function pickTruthy<T>(current: T | undefined, candidate: T | undefined): T | undefined {
  if (candidate === undefined || candidate === null || candidate === '') {
    return current;
  }
  return candidate;
}

export function dedupeEvents(events: Event[]): Event[] {
  const byId = new Map<string, Event>();

  for (const event of events) {
    const existing = byId.get(event.id);
    if (!existing) {
      byId.set(event.id, event);
      continue;
    }

    byId.set(event.id, {
      ...existing,
      title: pickTruthy(existing.title, event.title) ?? existing.title,
      venue: pickTruthy(existing.venue, event.venue) ?? existing.venue,
      startUtc: pickTruthy(existing.startUtc, event.startUtc) ?? existing.startUtc,
      endUtc: pickTruthy(existing.endUtc, event.endUtc),
      url: pickTruthy(existing.url, event.url),
      description: pickTruthy(existing.description, event.description),
      price: pickTruthy(existing.price, event.price),
      genre: pickTruthy(existing.genre, event.genre),
      imageUrl: pickTruthy(existing.imageUrl, event.imageUrl),
      sources: Array.from(new Set([...existing.sources, ...event.sources])),
    });
  }

  return Array.from(byId.values());
}

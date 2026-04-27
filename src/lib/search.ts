import type { City, Event } from '../types';
import { embedSearchQuery } from './openai';
import { dayjs } from './time';

interface SearchInput {
  events: Event[];
  query: string;
  cities: City[];
  openaiApiKey: string;
}

interface DateRange {
  start: number;
  end: number;
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) {
    return -1;
  }

  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (let i = 0; i < a.length; i += 1) {
    const aValue = a[i] ?? 0;
    const bValue = b[i] ?? 0;

    dot += aValue * bValue;
    magA += aValue * aValue;
    magB += bValue * bValue;
  }

  if (magA === 0 || magB === 0) {
    return -1;
  }

  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

function parseDateKeyword(query: string): DateRange | null {
  const q = query.trim().toLowerCase();
  const now = dayjs();

  if (q === 'tonight') {
    return {
      start: now.startOf('day').valueOf(),
      end: now.endOf('day').valueOf(),
    };
  }

  if (q === 'tomorrow') {
    const target = now.add(1, 'day');
    return {
      start: target.startOf('day').valueOf(),
      end: target.endOf('day').valueOf(),
    };
  }

  if (q === 'this weekend') {
    const saturday = now.day() <= 6 ? now.day(6) : now.add(1, 'week').day(6);
    const sunday = saturday.add(1, 'day');
    return {
      start: saturday.startOf('day').valueOf(),
      end: sunday.endOf('day').valueOf(),
    };
  }

  const weekdayMap: Record<string, number> = {
    sunday: 0,
    monday: 1,
    tuesday: 2,
    wednesday: 3,
    thursday: 4,
    friday: 5,
    saturday: 6,
  };

  if (weekdayMap[q] !== undefined) {
    const target = now.day(weekdayMap[q]);
    const adjusted = target.isBefore(now, 'day') ? target.add(1, 'week') : target;
    return {
      start: adjusted.startOf('day').valueOf(),
      end: adjusted.endOf('day').valueOf(),
    };
  }

  return null;
}

function lexicalSearch(events: Event[], query: string): Event[] {
  const q = query.toLowerCase().trim();
  const tokens = q
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2);

  return events
    .map((event) => {
      const text = `${event.title} ${event.venue} ${event.description ?? ''}`.toLowerCase();
      const exactPhrase = text.includes(q) ? 1 : 0;
      const tokenHits = tokens.reduce((count, token) => (text.includes(token) ? count + 1 : count), 0);
      const score = exactPhrase * 100 + tokenHits;

      return { event, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.event.startUtc.localeCompare(b.event.startUtc))
    .map((entry) => entry.event);
}

export async function searchEvents({ events, query, cities, openaiApiKey }: SearchInput): Promise<Event[]> {
  const now = dayjs();
  const max = now.add(14, 'day').endOf('day');

  const candidates = events
    .filter((event) => cities.includes(event.city))
    .filter((event) => {
      const start = dayjs(event.startUtc);
      return start.isAfter(now.subtract(1, 'minute')) && start.isBefore(max.add(1, 'minute'));
    })
    .sort((a, b) => a.startUtc.localeCompare(b.startUtc));

  if (!query.trim()) {
    return candidates;
  }

  const dateRange = parseDateKeyword(query);
  if (dateRange) {
    return candidates.filter((event) => {
      const timestamp = dayjs(event.startUtc).valueOf();
      return timestamp >= dateRange.start && timestamp <= dateRange.end;
    });
  }

  const contains = lexicalSearch(candidates, query);

  if (!openaiApiKey) {
    return contains;
  }

  const queryEmbedding = await embedSearchQuery(openaiApiKey, query);

  const ranked = candidates
    .filter((event) => Array.isArray(event.embedding) && event.embedding.length > 0)
    .map((event) => ({
      event,
      similarity: cosineSimilarity(queryEmbedding, event.embedding ?? []),
    }))
    .filter((entry) => entry.similarity >= 0.35)
    .sort((a, b) => b.similarity - a.similarity || a.event.startUtc.localeCompare(b.event.startUtc))
    .map((entry) => entry.event);

  const seen = new Set(ranked.map((event) => event.id));
  const merged = [...ranked];

  for (const event of contains) {
    if (!seen.has(event.id)) {
      seen.add(event.id);
      merged.push(event);
    }
  }

  return merged.length > 0 ? merged : candidates;
}

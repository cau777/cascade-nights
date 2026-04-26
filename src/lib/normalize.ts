import { CITY_CENTERS } from '../config/constants';
import type { Event, RawEvent } from '../types';
import { dayjs } from './time';

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/^(live:|presents|an evening with)\s+/i, '')
    .replace(/\b(feat\.?|featuring|with support from)\b.*$/i, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeVenue(venue: string): string {
  return venue
    .toLowerCase()
    .replace(/^the\s+/i, '')
    .replace(/\b(theatre|ballroom|cabaret)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function hashString(input: string): string {
  let hash = 2166136261;

  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function buildEventId(raw: RawEvent): string {
  const tz = CITY_CENTERS[raw.city].tz;
  const dateLocalYmd = dayjs(raw.startUtc).tz(tz).format('YYYY-MM-DD');
  const normTitle = normalizeTitle(raw.title);
  const normVenue = normalizeVenue(raw.venue);
  const dedupeKey = `${raw.city}|${dateLocalYmd}|${normVenue}|${normTitle.slice(0, 30)}`;
  return hashString(dedupeKey);
}

export function normalizeRawEvents(rawEvents: RawEvent[]): Event[] {
  return rawEvents.map((raw) => ({
    ...raw,
    id: buildEventId(raw),
    sources: [raw.sourceId],
  }));
}

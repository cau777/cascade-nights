import { CITY_CENTERS, WINDOW_DAYS } from '../config/constants';
import type { City, RawEvent, SourceDef } from '../types';
import { dayjs } from './time';

interface TicketmasterEvent {
  name?: string;
  dates?: {
    start?: {
      dateTime?: string;
      localDate?: string;
      localTime?: string;
    };
  };
  _embedded?: {
    venues?: Array<{
      name?: string;
      city?: { name?: string };
    }>;
  };
  url?: string;
  info?: string;
  classifications?: Array<{
    segment?: { name?: string };
    genre?: { name?: string };
  }>;
  images?: Array<{ url?: string }>;
}

interface TicketmasterResponse {
  _embedded?: {
    events?: TicketmasterEvent[];
  };
}

export interface TicketmasterFetchResult {
  rawEvents: RawEvent[];
  status: number;
}

function sanitizeError(message: string, apiKey: string): string {
  if (!apiKey) {
    return message;
  }
  return message.replaceAll(apiKey, '***');
}

function toTicketmasterDateTime(value: ReturnType<typeof dayjs>): string {
  return value.utc().format('YYYY-MM-DDTHH:mm:ss[Z]');
}

function buildTicketmasterUrl(source: SourceDef, apiKey: string): string {
  const center = CITY_CENTERS[source.city];
  const startDateTime = toTicketmasterDateTime(dayjs().utc().startOf('day'));
  const endDateTime = toTicketmasterDateTime(dayjs().utc().add(WINDOW_DAYS, 'day').endOf('day'));

  const url = new URL('https://app.ticketmaster.com/discovery/v2/events.json');
  url.searchParams.set('apikey', apiKey);
  url.searchParams.set('latlong', `${center.lat},${center.lon}`);
  url.searchParams.set('radius', '25');
  url.searchParams.set('unit', 'miles');
  url.searchParams.set('startDateTime', startDateTime);
  url.searchParams.set('endDateTime', endDateTime);
  url.searchParams.set('size', '200');
  url.searchParams.set('sort', 'date,asc');

  return url.toString();
}

function parsePayload(payload: TicketmasterResponse, source: SourceDef): RawEvent[] {
  const events = payload._embedded?.events ?? [];
  return events
    .map((event) => mapTicketmasterEvent(source.id, source.city, event))
    .filter((value): value is RawEvent => Boolean(value));
}

export async function testTicketmasterApiKey(apiKey: string): Promise<void> {
  const source: SourceDef = {
    id: 'ticketmaster_test',
    city: 'vancouver',
    kind: 'ticketmaster',
    name: 'Ticketmaster Test',
    url: 'https://app.ticketmaster.com/discovery/v2/events.json',
    renderMode: 'static',
    enabledByDefault: false,
  };

  await fetchTicketmasterEvents(source, apiKey);
}

export async function fetchTicketmasterEvents(
  source: SourceDef,
  apiKey: string,
): Promise<TicketmasterFetchResult> {
  const targetUrl = buildTicketmasterUrl(source, apiKey);
  const response = await fetch(targetUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; PNWEventsBot/1.0)',
    },
  });
  const text = await response.text();

  if (!response.ok) {
    throw new Error(`Ticketmaster HTTP ${response.status}: ${text.slice(0, 200)}`);
  }

  let payload: TicketmasterResponse;
  try {
    payload = JSON.parse(text) as TicketmasterResponse;
  } catch {
    throw new Error('invalid Ticketmaster response');
  }

  return {
    rawEvents: parsePayload(payload, source),
    status: response.status,
  };
}

function mapTicketmasterEvent(sourceId: string, city: City, event: TicketmasterEvent): RawEvent | null {
  const title = event.name?.trim();
  const venue = event._embedded?.venues?.[0]?.name?.trim() ?? '';
  const dateTime = event.dates?.start?.dateTime;

  if (!title || !venue || !dateTime) {
    return null;
  }

  return {
    sourceId,
    title,
    startUtc: dayjs(dateTime).utc().toISOString(),
    venue,
    city,
    url: event.url,
    description: event.info?.slice(0, 280),
    genre: event.classifications?.[0]?.genre?.name || event.classifications?.[0]?.segment?.name,
    imageUrl: event.images?.[0]?.url,
  };
}

export function sanitizeTicketmasterErrorMessage(text: string, apiKey: string): string {
  return sanitizeError(text, apiKey);
}

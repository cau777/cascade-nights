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

function sanitizeError(message: string, apiKey: string): string {
  return message.replaceAll(apiKey, '***');
}

export async function testTicketmasterApiKey(apiKey: string): Promise<void> {
  const url = new URL('https://app.ticketmaster.com/discovery/v2/events.json');
  url.searchParams.set('apikey', apiKey);
  url.searchParams.set('size', '1');
  url.searchParams.set('countryCode', 'US');

  const response = await fetch(url.toString());

  if (!response.ok) {
    throw new Error(`${response.status}: Ticketmaster API test failed`);
  }
}

export async function fetchTicketmasterEvents(
  source: SourceDef,
  apiKey: string,
): Promise<{ rawEvents: RawEvent[]; status: number }> {
  const center = CITY_CENTERS[source.city];
  const startDateTime = dayjs().utc().startOf('day').toISOString();
  const endDateTime = dayjs().utc().add(WINDOW_DAYS, 'day').endOf('day').toISOString();

  const url = new URL('https://app.ticketmaster.com/discovery/v2/events.json');
  url.searchParams.set('apikey', apiKey);
  url.searchParams.set('latlong', `${center.lat},${center.lon}`);
  url.searchParams.set('radius', '25');
  url.searchParams.set('unit', 'miles');
  url.searchParams.set('startDateTime', startDateTime);
  url.searchParams.set('endDateTime', endDateTime);
  url.searchParams.set('size', '200');
  url.searchParams.set('sort', 'date,asc');

  const response = await fetch(url.toString());

  if (!response.ok) {
    const message = sanitizeError(`HTTP ${response.status} from Ticketmaster`, apiKey);
    throw new Error(message);
  }

  const payload = (await response.json()) as TicketmasterResponse;
  const events = payload._embedded?.events ?? [];

  return {
    rawEvents: events
      .map((event) => mapTicketmasterEvent(source.id, source.city, event))
      .filter((value): value is RawEvent => Boolean(value)),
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

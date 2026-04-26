import { CITY_CENTERS, WINDOW_DAYS } from '../config/constants';
import type { City, ProxyConfig, RawEvent, SourceDef } from '../types';
import { fetchViaProxy, type ProxyAttempt } from './proxy';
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
  proxyUsed: string;
  proxyAttempts: ProxyAttempt[];
}

function sanitizeError(message: string, apiKey: string): string {
  return message.replaceAll(apiKey, '***');
}

function buildTicketmasterUrl(source: SourceDef, apiKey: string): string {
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

  return url.toString();
}

function secureTicketmasterProxies(proxies: ProxyConfig[]): ProxyConfig[] {
  return proxies.filter((proxy) => proxy.enabled && proxy.mode === 'post_json' && proxy.endpoint.trim());
}

function parsePayload(payload: TicketmasterResponse, source: SourceDef): RawEvent[] {
  const events = payload._embedded?.events ?? [];
  return events
    .map((event) => mapTicketmasterEvent(source.id, source.city, event))
    .filter((value): value is RawEvent => Boolean(value));
}

export async function testTicketmasterApiKey(apiKey: string, proxies: ProxyConfig[]): Promise<void> {
  const secureProxies = secureTicketmasterProxies(proxies);

  if (secureProxies.length === 0) {
    throw new Error('Add at least one enabled POST JSON proxy before testing Ticketmaster.');
  }

  const source: SourceDef = {
    id: 'ticketmaster_test',
    city: 'vancouver',
    kind: 'ticketmaster',
    name: 'Ticketmaster Test',
    url: 'https://app.ticketmaster.com/discovery/v2/events.json',
    enabledByDefault: false,
  };

  await fetchTicketmasterEvents(source, apiKey, proxies);
}

export async function fetchTicketmasterEvents(
  source: SourceDef,
  apiKey: string,
  proxies: ProxyConfig[],
): Promise<TicketmasterFetchResult> {
  const secureProxies = secureTicketmasterProxies(proxies);

  if (secureProxies.length === 0) {
    throw new Error('no secure Ticketmaster proxy configured (add POST JSON proxy in Settings)');
  }

  const targetUrl = buildTicketmasterUrl(source, apiKey);
  const proxied = await fetchViaProxy(targetUrl, {
    proxies: secureProxies,
    minBodyLength: 20,
    redactions: [apiKey],
  });

  let payload: TicketmasterResponse;
  try {
    payload = JSON.parse(proxied.text) as TicketmasterResponse;
  } catch {
    throw new Error('invalid Ticketmaster response through proxy');
  }

  return {
    rawEvents: parsePayload(payload, source),
    status: proxied.status,
    proxyUsed: proxied.proxy,
    proxyAttempts: proxied.attempts,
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

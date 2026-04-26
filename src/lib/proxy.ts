export interface FetchPageResult {
  body: string;
  status: number;
  bytes: number;
}

export async function fetchPage(targetUrl: string, signal?: AbortSignal): Promise<FetchPageResult> {
  const res = await fetch(targetUrl, {
    signal,
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; PNWEventsBot/1.0)',
    },
  });
  const body = await res.text();
  return { body, status: res.status, bytes: body.length };
}

import { Capacitor, CapacitorHttp } from '@capacitor/core';

export interface FetchPageResult {
  body: string;
  status: number;
  bytes: number;
}

function responseBodyToString(data: unknown): string {
  if (typeof data === 'string') {
    return data;
  }

  if (data == null) {
    return '';
  }

  return JSON.stringify(data);
}

export async function fetchPage(targetUrl: string, signal?: AbortSignal): Promise<FetchPageResult> {
  if (Capacitor.isNativePlatform()) {
    const nativeResponse = await CapacitorHttp.request({
      url: targetUrl,
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; PNWEventsBot/1.0)',
      },
      responseType: 'text',
    });

    const body = responseBodyToString(nativeResponse.data);
    return { body, status: nativeResponse.status, bytes: body.length };
  }

  const res = await fetch(targetUrl, {
    signal,
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; PNWEventsBot/1.0)',
    },
  });
  const body = await res.text();
  return { body, status: res.status, bytes: body.length };
}

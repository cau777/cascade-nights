import { Capacitor, CapacitorHttp } from '@capacitor/core';

const REQUEST_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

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
        'User-Agent': REQUEST_USER_AGENT,
      },
      responseType: 'text',
    });

    const body = responseBodyToString(nativeResponse.data);
    return { body, status: nativeResponse.status, bytes: body.length };
  }

  const res = await fetch(targetUrl, {
    signal,
    headers: {
      'User-Agent': REQUEST_USER_AGENT,
    },
  });
  const body = await res.text();
  return { body, status: res.status, bytes: body.length };
}

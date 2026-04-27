import { Capacitor, CapacitorHttp } from '@capacitor/core';

const REQUEST_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

export interface FetchPageResult {
  body: string;
  status: number;
  bytes: number;
}

function redactUrl(targetUrl: string): string {
  try {
    const url = new URL(targetUrl);
    for (const key of ['apikey', 'api_key', 'key', 'token', 'access_token']) {
      if (url.searchParams.has(key)) {
        url.searchParams.set(key, '***');
      }
    }
    return url.toString();
  } catch {
    return targetUrl;
  }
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
  const startedAt = Date.now();
  const safeUrl = redactUrl(targetUrl);
  console.info('[fetch] start', { url: safeUrl, native: Capacitor.isNativePlatform() });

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
    console.info('[fetch] done', {
      url: safeUrl,
      status: nativeResponse.status,
      bytes: body.length,
      durationMs: Date.now() - startedAt,
      transport: 'capacitor-http',
    });
    return { body, status: nativeResponse.status, bytes: body.length };
  }

  const res = await fetch(targetUrl, {
    signal,
    headers: {
      'User-Agent': REQUEST_USER_AGENT,
    },
  });
  const body = await res.text();
  console.info('[fetch] done', {
    url: safeUrl,
    status: res.status,
    bytes: body.length,
    durationMs: Date.now() - startedAt,
    transport: 'fetch',
  });
  return { body, status: res.status, bytes: body.length };
}

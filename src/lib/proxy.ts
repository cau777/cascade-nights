import type { ProxyConfig } from '../types';

export const DEFAULT_PROXIES: ProxyConfig[] = [
  {
    id: 'corsproxy_io',
    name: 'corsproxy.io',
    endpoint: 'https://corsproxy.io/?url=',
    mode: 'query',
    enabled: true,
  },
  {
    id: 'allorigins_win',
    name: 'allorigins.win',
    endpoint: 'https://api.allorigins.win/raw?url=',
    mode: 'query',
    enabled: true,
  },
  {
    id: 'codetabs',
    name: 'api.codetabs.com',
    endpoint: 'https://api.codetabs.com/v1/proxy/?quest=',
    mode: 'query',
    enabled: true,
  },
  {
    id: 'cors_sh',
    name: 'proxy.cors.sh',
    endpoint: 'https://proxy.cors.sh/',
    mode: 'path',
    enabled: true,
  },
];

export interface ProxyAttempt {
  proxy: string;
  status?: number;
  error?: string;
  durationMs: number;
}

export interface ProxyFetchResult {
  text: string;
  status: number;
  proxy: string;
  attempts: ProxyAttempt[];
}

interface ProxyFetchOptions {
  proxies?: ProxyConfig[];
  signal?: AbortSignal;
  minBodyLength?: number;
  redactions?: string[];
}

function now(): number {
  return Date.now();
}

function sanitizeText(text: string, redactions: string[] = []): string {
  return redactions.reduce((acc, item) => (item ? acc.replaceAll(item, '***') : acc), text);
}

function buildProxyRequest(proxy: ProxyConfig, targetUrl: string): { url: string; init: RequestInit } {
  if (proxy.mode === 'query') {
    return {
      url: `${proxy.endpoint}${encodeURIComponent(targetUrl)}`,
      init: { method: 'GET' },
    };
  }

  if (proxy.mode === 'path') {
    return {
      url: `${proxy.endpoint}${targetUrl}`,
      init: { method: 'GET' },
    };
  }

  return {
    url: proxy.endpoint,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: targetUrl }),
    },
  };
}

function timeoutSignal(timeoutMs: number, external?: AbortSignal): AbortSignal {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  if (external) {
    external.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timer);
        controller.abort();
      },
      { once: true },
    );
  }

  return controller.signal;
}

function orderedEnabledProxies(proxies: ProxyConfig[]): ProxyConfig[] {
  return proxies.filter((proxy) => proxy.enabled && proxy.endpoint.trim().length > 0);
}

export async function fetchViaProxy(targetUrl: string, options: ProxyFetchOptions = {}): Promise<ProxyFetchResult> {
  const {
    proxies = DEFAULT_PROXIES,
    signal,
    minBodyLength = 200,
    redactions = [],
  } = options;

  let lastErr: unknown = new Error('unknown proxy failure');
  const attempts: ProxyAttempt[] = [];
  const ordered = orderedEnabledProxies(proxies);

  for (const proxy of ordered) {
    const startedAt = now();
    const request = buildProxyRequest(proxy, targetUrl);

    try {
      const response = await fetch(request.url, {
        ...request.init,
        signal: timeoutSignal(15_000, signal),
      });
      const durationMs = now() - startedAt;
      const text = await response.text();

      if (!response.ok) {
        attempts.push({ proxy: proxy.name, status: response.status, durationMs });
        lastErr = new Error(`HTTP ${response.status}`);
        continue;
      }

      if (!text || text.length < minBodyLength) {
        attempts.push({ proxy: proxy.name, status: response.status, durationMs, error: 'empty body' });
        lastErr = new Error('empty body');
        continue;
      }

      attempts.push({ proxy: proxy.name, status: response.status, durationMs });
      return {
        text,
        status: response.status,
        proxy: proxy.name,
        attempts,
      };
    } catch (error) {
      attempts.push({
        proxy: proxy.name,
        durationMs: now() - startedAt,
        error: sanitizeText(error instanceof Error ? error.message : String(error), redactions),
      });
      lastErr = error;
    }
  }

  throw Object.assign(new Error(sanitizeText(`All proxies failed: ${String(lastErr)}`, redactions)), {
    attempts,
  });
}

export function resetProxyRuntimeState(): void {
  // Reserved for future adaptive ordering features.
}

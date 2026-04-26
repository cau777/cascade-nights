const PROXIES = [
  { name: 'corsproxy.io', wrap: (u: string) => `https://corsproxy.io/?url=${encodeURIComponent(u)}` },
  {
    name: 'allorigins.win',
    wrap: (u: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  },
  {
    name: 'api.codetabs.com',
    wrap: (u: string) => `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(u)}`,
  },
  { name: 'proxy.cors.sh', wrap: (u: string) => `https://proxy.cors.sh/${u}` },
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

export async function fetchViaProxy(targetUrl: string, signal?: AbortSignal): Promise<ProxyFetchResult> {
  let lastErr: unknown = new Error('unknown proxy failure');
  const attempts: ProxyAttempt[] = [];

  for (const proxy of PROXIES) {
    const startedAt = Date.now();

    try {
      const response = await fetch(proxy.wrap(targetUrl), { signal });
      const durationMs = Date.now() - startedAt;
      const text = await response.text();

      if (!response.ok) {
        attempts.push({ proxy: proxy.name, status: response.status, durationMs });
        lastErr = new Error(`HTTP ${response.status}`);
        continue;
      }

      if (!text || text.length < 200) {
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
        durationMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
      });
      lastErr = error;
    }
  }

  throw Object.assign(new Error(`All proxies failed: ${String(lastErr)}`), {
    attempts,
  });
}

import { fetchPage, type FetchPageResult } from './proxy';

interface RenderPageOptions {
  settleMs?: number;
  signal?: AbortSignal;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export async function renderPage(targetUrl: string, options: RenderPageOptions = {}): Promise<FetchPageResult> {
  const { settleMs = 2_000, signal } = options;

  // Native headless WebView rendering will be added in the Capacitor plugin stage.
  // Until then, this keeps the pipeline contract stable.
  const page = await fetchPage(targetUrl, signal);
  await delay(settleMs);
  return page;
}

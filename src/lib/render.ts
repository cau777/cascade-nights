import { Capacitor, registerPlugin } from '@capacitor/core';
import { fetchPage, type FetchPageResult } from './proxy';

interface RenderPageOptions {
  settleMs?: number;
  signal?: AbortSignal;
}

interface HiddenWebViewRenderOptions {
  url: string;
  settleMs?: number;
  timeoutMs?: number;
}

interface HiddenWebViewPlugin {
  renderPage(options: HiddenWebViewRenderOptions): Promise<FetchPageResult>;
}

const HiddenWebView = registerPlugin<HiddenWebViewPlugin>('HiddenWebView');

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export async function renderPage(targetUrl: string, options: RenderPageOptions = {}): Promise<FetchPageResult> {
  const { settleMs = 2_000, signal } = options;

  if (Capacitor.isNativePlatform()) {
    try {
      const rendered = await HiddenWebView.renderPage({
        url: targetUrl,
        settleMs,
        timeoutMs: 30_000,
      });
      return rendered;
    } catch (error) {
      console.warn('[render] hidden-webview failed, falling back to fetch', error);
    }
  }

  const page = await fetchPage(targetUrl, signal);
  await delay(settleMs);
  return page;
}

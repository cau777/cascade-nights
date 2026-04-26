import { SOURCES } from '../config/sources';
import { SETTINGS_KEY } from '../config/constants';
import type { ProxyConfig, Settings } from '../types';
import { DEFAULT_PROXIES } from './proxy';

function cloneProxy(proxy: ProxyConfig): ProxyConfig {
  return { ...proxy };
}

const DEFAULTS: Settings = {
  geminiApiKey: '',
  ticketmasterApiKey: '',
  enabledCities: ['vancouver', 'seattle'],
  enabledSourceIds: SOURCES.filter((s) => s.enabledByDefault).map((s) => s.id),
  proxies: DEFAULT_PROXIES.map(cloneProxy),
  lastRefreshAt: null,
};

function mergeProxies(partialProxies?: ProxyConfig[]): ProxyConfig[] {
  const partial = (partialProxies ?? []).map(cloneProxy);
  if (partial.length === 0) {
    return DEFAULT_PROXIES.map(cloneProxy);
  }

  const defaultById = new Map(DEFAULT_PROXIES.map((proxy) => [proxy.id, proxy]));

  // Preserve user-defined order from stored settings.
  const merged = partial.map((proxy) => {
    const defaultProxy = defaultById.get(proxy.id);
    if (!defaultProxy) {
      return proxy;
    }

    // Keep user-tweaked fields while inheriting any new default fields.
    return { ...defaultProxy, ...proxy };
  });

  // Add newly introduced default proxies that do not exist in stored settings.
  for (const defaultProxy of DEFAULT_PROXIES) {
    if (!merged.some((proxy) => proxy.id === defaultProxy.id)) {
      merged.push(cloneProxy(defaultProxy));
    }
  }

  return merged;
}

function mergeSettings(partial?: Partial<Settings>): Settings {
  const defaultSourceIds = SOURCES.filter((s) => s.enabledByDefault).map((s) => s.id);
  const mergedEnabled = new Set([...(partial?.enabledSourceIds ?? []), ...defaultSourceIds]);

  return {
    ...DEFAULTS,
    ...partial,
    enabledSourceIds: Array.from(mergedEnabled),
    proxies: mergeProxies(partial?.proxies),
  };
}

export function loadSettings(): Settings {
  const raw = localStorage.getItem(SETTINGS_KEY);
  if (!raw) {
    return mergeSettings();
  }

  try {
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return mergeSettings(parsed);
  } catch {
    return mergeSettings();
  }
}

export function saveSettings(settings: Settings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const next = mergeSettings({ ...loadSettings(), ...patch });
  saveSettings(next);
  return next;
}

export function maskKey(value: string): string {
  if (!value) {
    return '';
  }

  if (value.length <= 4) {
    return '•'.repeat(value.length);
  }

  return `${'•'.repeat(Math.max(0, value.length - 4))}${value.slice(-4)}`;
}

export function resetProxiesToDefaults(): ProxyConfig[] {
  return DEFAULT_PROXIES.map(cloneProxy);
}

export { DEFAULTS };

import { SOURCES } from '../config/sources';
import { SETTINGS_KEY } from '../config/constants';
import type { ProxyConfig, Settings } from '../types';
import { DEFAULT_PROXIES } from './proxy';

const DEFAULTS: Settings = {
  geminiApiKey: '',
  ticketmasterApiKey: '',
  enabledCities: ['vancouver', 'seattle'],
  enabledSourceIds: SOURCES.filter((s) => s.enabledByDefault).map((s) => s.id),
  proxies: DEFAULT_PROXIES,
  lastRefreshAt: null,
};

function mergeProxies(partialProxies?: ProxyConfig[]): ProxyConfig[] {
  const partial = partialProxies ?? [];
  const partialMap = new Map(partial.map((proxy) => [proxy.id, proxy]));

  const merged = DEFAULT_PROXIES.map((proxy) => partialMap.get(proxy.id) ?? proxy);

  for (const proxy of partial) {
    if (!merged.some((item) => item.id === proxy.id)) {
      merged.push(proxy);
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
    return DEFAULTS;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return mergeSettings(parsed);
  } catch {
    return DEFAULTS;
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
  return DEFAULT_PROXIES;
}

export { DEFAULTS };

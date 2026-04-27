import { SOURCES } from '../config/sources';
import { SETTINGS_KEY } from '../config/constants';
import type { Settings } from '../types';

const DEFAULTS: Settings = {
  openaiApiKey: '',
  ticketmasterApiKey: '',
  enabledCities: ['vancouver', 'seattle'],
  enabledSourceIds: SOURCES.filter((s) => s.enabledByDefault).map((s) => s.id),
  lastRefreshAt: null,
};

function mergeSettings(
  partial?: Partial<Settings> & { proxies?: unknown; geminiApiKey?: string },
): Settings {
  const defaultSourceIds = SOURCES.filter((s) => s.enabledByDefault).map((s) => s.id);
  const mergedEnabled = new Set([...(partial?.enabledSourceIds ?? []), ...defaultSourceIds]);
  const openaiApiKey = partial?.openaiApiKey ?? partial?.geminiApiKey ?? DEFAULTS.openaiApiKey;

  return {
    openaiApiKey,
    ticketmasterApiKey: partial?.ticketmasterApiKey ?? DEFAULTS.ticketmasterApiKey,
    enabledCities: partial?.enabledCities ?? DEFAULTS.enabledCities,
    enabledSourceIds: Array.from(mergedEnabled),
    lastRefreshAt: partial?.lastRefreshAt ?? DEFAULTS.lastRefreshAt,
  };
}

export function loadSettings(): Settings {
  const raw = localStorage.getItem(SETTINGS_KEY);
  if (!raw) {
    return mergeSettings();
  }

  try {
    const parsed = JSON.parse(raw) as Partial<Settings> & { geminiApiKey?: string };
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
export { DEFAULTS };

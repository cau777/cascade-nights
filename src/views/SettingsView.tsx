import { Card, Stack, Title } from '@mantine/core';
import { ApiKeyField } from '../components/ApiKeyField';
import { testGeminiApiKey } from '../lib/gemini';
import { loadSettings, maskKey, saveSettings } from '../lib/settings';
import { testTicketmasterApiKey } from '../lib/ticketmaster';
import type { Settings } from '../types';

interface SettingsViewProps {
  settings: Settings;
  onSettingsChange: (settings: Settings) => void;
}

export function SettingsView({ settings, onSettingsChange }: SettingsViewProps) {
  const update = (patch: Partial<Settings>) => {
    const next = { ...loadSettings(), ...patch };
    saveSettings(next);
    onSettingsChange(next);
  };

  return (
    <Stack>
      <Title order={3}>Settings</Title>
      <Card withBorder>
        <Stack>
          <ApiKeyField
            label="Gemini API key"
            value={settings.geminiApiKey}
            maskedValue={maskKey(settings.geminiApiKey)}
            onSave={(geminiApiKey) => update({ geminiApiKey })}
            onTest={testGeminiApiKey}
          />
          <ApiKeyField
            label="Ticketmaster API key"
            value={settings.ticketmasterApiKey}
            maskedValue={maskKey(settings.ticketmasterApiKey)}
            onSave={(ticketmasterApiKey) => update({ ticketmasterApiKey })}
            onTest={testTicketmasterApiKey}
          />
        </Stack>
      </Card>
    </Stack>
  );
}

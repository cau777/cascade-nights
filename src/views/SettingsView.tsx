import {
  Accordion,
  Button,
  Card,
  Group,
  Modal,
  PasswordInput,
  Stack,
  Switch,
  Text,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useState } from 'react';
import { SOURCES } from '../config/sources';
import { ACTIVE_TAB_KEY, SETTINGS_KEY } from '../config/constants';
import { SourceToggle } from '../components/SourceToggle';
import { db } from '../lib/db';
import { testOpenAiApiKey } from '../lib/openai';
import { loadSettings, maskKey, saveSettings } from '../lib/settings';
import { testTicketmasterApiKey } from '../lib/ticketmaster';
import type { Settings } from '../types';

interface SettingsViewProps {
  settings: Settings;
  onSettingsChange: (settings: Settings) => void;
}

function ApiField({
  label,
  value,
  onSave,
  onTest,
}: {
  label: string;
  value: string;
  onSave: (value: string) => void;
  onTest: (value: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(value);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  return (
    <Stack gap="xs">
      <PasswordInput
        label={label}
        value={draft}
        placeholder="Paste API key"
        onChange={(event) => setDraft(event.currentTarget.value)}
      />
      <Group justify="space-between">
        <Text size="xs" c="dimmed">
          Saved: {maskKey(value) || 'not set'}
        </Text>
        <Group gap="xs">
          <Button size="xs" variant="default" onClick={() => onSave(draft.trim())}>
            Save
          </Button>
          <Button
            size="xs"
            loading={testing}
            onClick={async () => {
              setTesting(true);
              setResult(null);
              try {
                await onTest(draft.trim());
                setResult('OK');
              } catch (error) {
                setResult(error instanceof Error ? error.message : 'Test failed');
              } finally {
                setTesting(false);
              }
            }}
          >
            Test
          </Button>
        </Group>
      </Group>
      {result ? (
        <Text size="xs" c={result === 'OK' ? 'teal' : 'orange'}>
          {result}
        </Text>
      ) : null}
    </Stack>
  );
}

export function SettingsView({ settings, onSettingsChange }: SettingsViewProps) {
  const [opened, { open, close }] = useDisclosure(false);

  const update = (patch: Partial<Settings>) => {
    const next = { ...loadSettings(), ...patch };
    saveSettings(next);
    onSettingsChange(next);
  };

  const byCity = {
    vancouver: SOURCES.filter((source) => source.city === 'vancouver'),
    seattle: SOURCES.filter((source) => source.city === 'seattle'),
  };

  return (
    <Stack>
      <Title order={3}>Settings</Title>

      <Card withBorder>
        <Stack>
          <ApiField
            label="OpenAI API key"
            value={settings.openaiApiKey}
            onSave={(openaiApiKey) => update({ openaiApiKey })}
            onTest={testOpenAiApiKey}
          />
          <ApiField
            label="Ticketmaster API key"
            value={settings.ticketmasterApiKey}
            onSave={(ticketmasterApiKey) => update({ ticketmasterApiKey })}
            onTest={testTicketmasterApiKey}
          />
        </Stack>
      </Card>

      <Card withBorder>
        <Stack>
          <Text fw={600}>Cities</Text>
          <Group>
            <Switch
              label="Vancouver"
              checked={settings.enabledCities.includes('vancouver')}
              onChange={(event) => {
                const checked = event.currentTarget.checked;
                const enabledCities = checked
                  ? (settings.enabledCities.includes('vancouver')
                      ? settings.enabledCities
                      : [...settings.enabledCities, 'vancouver'])
                  : settings.enabledCities.filter((city) => city !== 'vancouver');
                update({ enabledCities: enabledCities as Settings['enabledCities'] });
              }}
            />
            <Switch
              label="Seattle"
              checked={settings.enabledCities.includes('seattle')}
              onChange={(event) => {
                const checked = event.currentTarget.checked;
                const enabledCities = checked
                  ? (settings.enabledCities.includes('seattle')
                      ? settings.enabledCities
                      : [...settings.enabledCities, 'seattle'])
                  : settings.enabledCities.filter((city) => city !== 'seattle');
                update({ enabledCities: enabledCities as Settings['enabledCities'] });
              }}
            />
          </Group>
        </Stack>
      </Card>

      <Card withBorder>
        <Stack>
          <Text fw={600}>Sources</Text>
          <Accordion multiple defaultValue={['vancouver', 'seattle']}>
            <Accordion.Item value="vancouver">
              <Accordion.Control>Vancouver</Accordion.Control>
              <Accordion.Panel>
                <Stack>
                  {byCity.vancouver.map((source) => (
                    <SourceToggle
                      key={source.id}
                      label={source.name}
                      description={source.kind}
                      checked={settings.enabledSourceIds.includes(source.id)}
                      onChange={(checked) => {
                        const enabledSourceIds = checked
                          ? Array.from(new Set([...settings.enabledSourceIds, source.id]))
                          : settings.enabledSourceIds.filter((id) => id !== source.id);
                        update({ enabledSourceIds });
                      }}
                    />
                  ))}
                </Stack>
              </Accordion.Panel>
            </Accordion.Item>
            <Accordion.Item value="seattle">
              <Accordion.Control>Seattle</Accordion.Control>
              <Accordion.Panel>
                <Stack>
                  {byCity.seattle.map((source) => (
                    <SourceToggle
                      key={source.id}
                      label={source.name}
                      description={source.kind}
                      checked={settings.enabledSourceIds.includes(source.id)}
                      onChange={(checked) => {
                        const enabledSourceIds = checked
                          ? Array.from(new Set([...settings.enabledSourceIds, source.id]))
                          : settings.enabledSourceIds.filter((id) => id !== source.id);
                        update({ enabledSourceIds });
                      }}
                    />
                  ))}
                </Stack>
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>
        </Stack>
      </Card>

      <Card withBorder>
        <Stack>
          <Text fw={600}>Danger zone</Text>
          <Button color="red" variant="light" onClick={open}>
            Clear local data
          </Button>
        </Stack>
      </Card>

      <Modal opened={opened} onClose={close} title="Clear local data?">
        <Stack>
          <Text size="sm">
            This will wipe events, tracked items, reports, source cache, and local settings from this browser.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button
              color="red"
              onClick={async () => {
                await db.transaction('rw', db.events, db.tracked, db.reports, db.sourceCache, async () => {
                  await db.events.clear();
                  await db.tracked.clear();
                  await db.reports.clear();
                  await db.sourceCache.clear();
                });
                localStorage.removeItem(SETTINGS_KEY);
                localStorage.removeItem(ACTIVE_TAB_KEY);
                const next = loadSettings();
                saveSettings(next);
                onSettingsChange(next);
                close();
              }}
            >
              Clear
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}

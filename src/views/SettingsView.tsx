import {
  Accordion,
  ActionIcon,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  PasswordInput,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconArrowDown, IconArrowUp, IconPlus, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { SOURCES } from '../config/sources';
import { ACTIVE_TAB_KEY, SETTINGS_KEY } from '../config/constants';
import { SourceToggle } from '../components/SourceToggle';
import { db } from '../lib/db';
import { testGeminiApiKey } from '../lib/gemini';
import { loadSettings, maskKey, resetProxiesToDefaults, saveSettings } from '../lib/settings';
import { testTicketmasterApiKey } from '../lib/ticketmaster';
import type { ProxyConfig, ProxyMode, Settings } from '../types';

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

function modeOptions() {
  return [
    { value: 'query', label: 'Query URL (endpoint + encode(url))' },
    { value: 'path', label: 'Path URL (endpoint + raw url)' },
    { value: 'post_json', label: 'POST JSON ({ url })' },
  ];
}

function createProxyDraft(): ProxyConfig {
  return {
    id: `custom_${Date.now()}`,
    name: 'Custom proxy',
    endpoint: '',
    mode: 'query',
    enabled: true,
  };
}

export function SettingsView({ settings, onSettingsChange }: SettingsViewProps) {
  const [opened, { open, close }] = useDisclosure(false);

  const update = (patch: Partial<Settings>) => {
    const next = { ...loadSettings(), ...patch };
    saveSettings(next);
    onSettingsChange(next);
  };

  const updateProxy = (id: string, patch: Partial<ProxyConfig>) => {
    const proxies = settings.proxies.map((proxy) => (proxy.id === id ? { ...proxy, ...patch } : proxy));
    update({ proxies });
  };

  const removeProxy = (id: string) => {
    const proxies = settings.proxies.filter((proxy) => proxy.id !== id);
    update({ proxies });
  };

  const moveProxy = (id: string, direction: -1 | 1) => {
    const index = settings.proxies.findIndex((proxy) => proxy.id === id);
    if (index < 0) {
      return;
    }

    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= settings.proxies.length) {
      return;
    }

    const next = [...settings.proxies];
    const current = next[index];
    const target = next[targetIndex];

    if (!current || !target) {
      return;
    }

    next[index] = target;
    next[targetIndex] = current;
    update({ proxies: next });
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
            label="Gemini API key"
            value={settings.geminiApiKey}
            onSave={(geminiApiKey) => update({ geminiApiKey })}
            onTest={testGeminiApiKey}
          />
          <ApiField
            label="Ticketmaster API key"
            value={settings.ticketmasterApiKey}
            onSave={(ticketmasterApiKey) => update({ ticketmasterApiKey })}
            onTest={(apiKey) => testTicketmasterApiKey(apiKey, settings.proxies)}
          />
        </Stack>
      </Card>

      <Card withBorder>
        <Stack>
          <Group justify="space-between" align="center">
            <Text fw={600}>Proxies</Text>
            <Group gap="xs">
              <Button
                size="xs"
                variant="default"
                onClick={() => update({ proxies: resetProxiesToDefaults() })}
              >
                Reset defaults
              </Button>
              <Button
                size="xs"
                leftSection={<IconPlus size={14} />}
                onClick={() => update({ proxies: [...settings.proxies, createProxyDraft()] })}
              >
                Add proxy
              </Button>
            </Group>
          </Group>

          <Text size="xs" c="dimmed">
            Proxies are tried top-to-bottom in this exact order. Move entries to control which proxy is
            tried first.
          </Text>

          <Stack>
            {settings.proxies.map((proxy, index) => (
              <Card key={proxy.id} withBorder>
                <Stack gap="xs">
                  <Group justify="space-between" align="center" wrap="nowrap">
                    <Group gap="xs">
                      <Badge variant="light">Try #{index + 1}</Badge>
                      {!proxy.enabled ? <Badge color="gray">disabled</Badge> : null}
                    </Group>
                    <Group gap={4}>
                      <ActionIcon
                        variant="default"
                        disabled={index === 0}
                        onClick={() => moveProxy(proxy.id, -1)}
                        aria-label="Move proxy up"
                      >
                        <IconArrowUp size={14} />
                      </ActionIcon>
                      <ActionIcon
                        variant="default"
                        disabled={index === settings.proxies.length - 1}
                        onClick={() => moveProxy(proxy.id, 1)}
                        aria-label="Move proxy down"
                      >
                        <IconArrowDown size={14} />
                      </ActionIcon>
                      <ActionIcon color="red" variant="subtle" onClick={() => removeProxy(proxy.id)}>
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Group>
                  </Group>

                  <TextInput
                    label="Name"
                    value={proxy.name}
                    onChange={(event) => updateProxy(proxy.id, { name: event.currentTarget.value })}
                  />

                  <TextInput
                    label="Endpoint"
                    placeholder="https://example.com/proxy?url="
                    value={proxy.endpoint}
                    onChange={(event) => updateProxy(proxy.id, { endpoint: event.currentTarget.value })}
                  />

                  <Group grow>
                    <Select
                      label="Mode"
                      value={proxy.mode}
                      data={modeOptions()}
                      onChange={(value) => updateProxy(proxy.id, { mode: (value as ProxyMode) || 'query' })}
                    />
                    <Switch
                      label="Enabled"
                      mt={28}
                      checked={proxy.enabled}
                      onChange={(event) => updateProxy(proxy.id, { enabled: event.currentTarget.checked })}
                    />
                  </Group>
                </Stack>
              </Card>
            ))}
          </Stack>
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
            This will wipe events, tracked items, reports, and local settings from this browser.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button
              color="red"
              onClick={async () => {
                await db.transaction('rw', db.events, db.tracked, db.reports, async () => {
                  await db.events.clear();
                  await db.tracked.clear();
                  await db.reports.clear();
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

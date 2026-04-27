import { ActionIcon, Button, Drawer, Group, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconChevronDown, IconChevronUp } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { useReducer, useState } from 'react';
import type { RefreshReport, Settings, SourceRunResult } from '../types';
import { runRefresh } from '../lib/refresh';

interface RefreshButtonProps {
  settings: Settings;
  onSettingsRefresh: () => void;
  onViewStats: () => void;
}

type SourceStatusState = Record<string, SourceRunResult>;

type SourceStatusAction =
  | { type: 'reset' }
  | { type: 'upsert'; payload: SourceRunResult };
const SAFE_AREA_TOP = 'env(safe-area-inset-top, 0px)';
const DRAWER_TOP_OFFSET = `calc(72px + ${SAFE_AREA_TOP})`;

function reducer(state: SourceStatusState, action: SourceStatusAction): SourceStatusState {
  if (action.type === 'reset') {
    return {};
  }

  return {
    ...state,
    [action.payload.sourceId]: action.payload,
  };
}

export function RefreshButton({ settings, onSettingsRefresh, onViewStats }: RefreshButtonProps) {
  const [drawerOpened, setDrawerOpened] = useState(false);
  const [sourceState, dispatch] = useReducer(reducer, {});

  const mutation = useMutation({
    mutationFn: () =>
      runRefresh({
        settings,
        onSourceUpdate: (result) => {
          dispatch({ type: 'upsert', payload: result });
        },
      }),
    onMutate: () => {
      dispatch({ type: 'reset' });
    },
    onSuccess: (report: RefreshReport) => {
      onSettingsRefresh();
      const errors = report.totals.sourcesAttempted - report.totals.sourcesOk;

      notifications.show({
        title: 'Refresh complete',
        message: `Loaded ${report.totals.afterDedupe} events from ${report.totals.sourcesOk} sources, ${errors} errors`,
        color: errors > 0 ? 'orange' : 'teal',
      });

      if (!settings.openaiApiKey) {
        notifications.show({
          title: 'OpenAI key missing',
          message: 'Add an OpenAI API key in Settings to extract from venue sites.',
          color: 'orange',
        });
      }

      if (!settings.ticketmasterApiKey) {
        notifications.show({
          title: 'Ticketmaster key missing',
          message: 'Add a Ticketmaster API key in Settings to load Ticketmaster events.',
          color: 'orange',
        });
      }
    },
  });

  const sourceItems = Object.values(sourceState).sort((a, b) => a.sourceName.localeCompare(b.sourceName));

  return (
    <>
      <Group gap="xs">
        <Button loading={mutation.isPending} onClick={() => mutation.mutate()}>
          Refresh
        </Button>
        <ActionIcon variant="default" onClick={() => setDrawerOpened((opened) => !opened)}>
          {drawerOpened ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
        </ActionIcon>
      </Group>

      <Drawer
        opened={drawerOpened}
        onClose={() => setDrawerOpened(false)}
        title="Refresh progress"
        position="right"
        styles={{
          content: {
            top: DRAWER_TOP_OFFSET,
            height: `calc(100dvh - ${DRAWER_TOP_OFFSET})`,
          },
        }}
      >
        <Stack>
          {sourceItems.length === 0 ? (
            <Text c="dimmed" size="sm">
              Run refresh to see per-source progress.
            </Text>
          ) : (
            sourceItems.map((source) => (
              <Group key={source.sourceId} justify="space-between" align="flex-start">
                <div>
                  <Text size="sm">{source.sourceName}</Text>
                  <Text size="xs" c="dimmed">
                    {source.city} • {source.kind}
                  </Text>
                </div>
                <Text size="xs" c={source.ok ? 'teal' : 'red'}>
                  {source.ok ? 'ok' : source.errorMessage || 'error'}
                </Text>
              </Group>
            ))
          )}

          {mutation.isSuccess ? (
            <Button
              variant="light"
              onClick={() => {
                onViewStats();
                setDrawerOpened(false);
              }}
            >
              View details →
            </Button>
          ) : null}
        </Stack>
      </Drawer>
    </>
  );
}

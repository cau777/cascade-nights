import { Button } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';
import type { RefreshReport, Settings, SourceRunResult } from '../types';
import { runRefresh } from '../lib/refresh';

interface RefreshButtonProps {
  settings: Settings;
  onSettingsRefresh: () => void;
  onRunStart: (runId: string, startedAt: number) => void;
  onRunUpdate: (runId: string, result: SourceRunResult) => void;
  onRunEnd: (runId: string) => void;
}
export function RefreshButton({ settings, onSettingsRefresh, onRunStart, onRunUpdate, onRunEnd }: RefreshButtonProps) {
  const activeRunIdRef = useRef('');

  const mutation = useMutation({
    mutationFn: () =>
      runRefresh({
        settings,
        onSourceUpdate: (result) => {
          onRunUpdate(activeRunIdRef.current, result);
        },
      }),
    onMutate: () => {
      const startedAt = Date.now();
      activeRunIdRef.current = new Date(startedAt).toISOString();
      onRunStart(activeRunIdRef.current, startedAt);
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
    onSettled: () => {
      onRunEnd(activeRunIdRef.current);
    },
  });

  return (
    <Button loading={mutation.isPending} onClick={() => mutation.mutate()}>
      Refresh
    </Button>
  );
}

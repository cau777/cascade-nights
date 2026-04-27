import { Badge, Card, Group, Select, Stack, Text } from '@mantine/core';
import { useMemo, useState } from 'react';
import { dayjs } from '../lib/time';
import type { LiveRefreshRun, RefreshReport, SourceRunResult } from '../types';

interface StatsViewProps {
  reports: RefreshReport[];
  liveRun: LiveRefreshRun | null;
}

function formatDuration(ms: number): string {
  if (ms < 1000) {
    return `${ms} ms`;
  }
  return `${(ms / 1000).toFixed(1)} s`;
}

export function StatsView({ reports, liveRun }: StatsViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const options = useMemo(() => {
    const reportOptions = reports
      .slice()
      .reverse()
      .map((report) => ({
        value: report.id,
        label: `${dayjs(report.startedAt).format('YYYY-MM-DD HH:mm:ss')} • ${formatDuration(report.durationMs)}`,
      }));

    if (!liveRun) {
      return reportOptions;
    }

    return [
      {
        value: `live:${liveRun.id}`,
        label: `In progress • ${dayjs(liveRun.startedAt).format('YYYY-MM-DD HH:mm:ss')}`,
      },
      ...reportOptions,
    ];
  }, [liveRun, reports]);

  const selected = useMemo(() => {
    if (liveRun && (!selectedId || selectedId === `live:${liveRun.id}`)) {
      return {
        id: `live:${liveRun.id}`,
        isLive: true,
        startedAt: liveRun.startedAt,
        durationMs: Date.now() - liveRun.startedAt,
        sources: liveRun.sources,
      };
    }

    if (selectedId?.startsWith('live:') && liveRun && selectedId === `live:${liveRun.id}`) {
      return {
        id: selectedId,
        isLive: true,
        startedAt: liveRun.startedAt,
        durationMs: Date.now() - liveRun.startedAt,
        sources: liveRun.sources,
      };
    }

    if (reports.length === 0) {
      return null;
    }

    const report = selectedId
      ? reports.find((item) => item.id === selectedId) ?? reports[reports.length - 1]
      : reports[reports.length - 1];

    if (!report) {
      return null;
    }

    return {
      id: report.id,
      isLive: false,
      startedAt: report.startedAt,
      durationMs: report.durationMs,
      sources: report.sources,
    };
  }, [liveRun, reports, selectedId]);

  if (!selected) {
    return <Text c="dimmed">No refreshes have run. Click Refresh on the Discover tab to start.</Text>;
  }

  const sortedSources = selected.sources.slice().sort((a, b) => a.sourceName.localeCompare(b.sourceName));
  const sourcesOk = sortedSources.filter((source) => source.ok).length;
  const rawEvents = sortedSources.reduce((sum, source) => sum + (source.rawEvents ?? 0), 0);
  const filteredEvents = sortedSources.reduce((sum, source) => sum + (source.filteredEvents ?? 0), 0);

  return (
    <Stack>
      <Select label="Refresh run" value={selected.id} onChange={setSelectedId} data={options} />

      <Group>
        <Badge variant="light">{sortedSources.length} sources</Badge>
        <Badge variant="light">{sourcesOk} ok</Badge>
        <Badge variant="light">
          {rawEvents} → {filteredEvents}
        </Badge>
        <Badge variant="light">{formatDuration(selected.durationMs)}</Badge>
        {selected.isLive ? <Badge color="blue">in progress</Badge> : null}
      </Group>

      <Stack gap="sm">
        {sortedSources.map((source: SourceRunResult) => (
          <Card key={source.sourceId} withBorder>
            <Stack gap={4}>
              <Group justify="space-between" align="center">
                <Text fw={600}>{source.sourceName}</Text>
                <Badge color={source.ok ? 'teal' : 'red'} variant="light">
                  {source.ok ? 'ok' : 'error'}
                </Badge>
              </Group>

              <Group justify="space-between" align="center">
                <Text size="sm">
                  {(source.rawEvents ?? 0).toString()} → {(source.filteredEvents ?? 0).toString()}
                </Text>
                <Text size="sm" c="dimmed">
                  {formatDuration(source.durationMs)}
                </Text>
              </Group>

              <Text size="xs" c="dimmed">
                {source.city} • HTTP {source.httpStatus ?? '—'} • {source.rawBytes ?? '—'} bytes
              </Text>

              {source.errorMessage ? (
                <Text size="xs" c="red">
                  {source.errorMessage}
                </Text>
              ) : null}
            </Stack>
          </Card>
        ))}
      </Stack>

      <Text size="sm" c="dimmed">
        Stats are kept for the last 10 completed refreshes.
      </Text>
    </Stack>
  );
}

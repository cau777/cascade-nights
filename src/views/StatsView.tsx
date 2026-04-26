import { Badge, Card, Select, Stack, Table, Text } from '@mantine/core';
import { useMemo, useState } from 'react';
import type { RefreshReport } from '../types';
import { dayjs } from '../lib/time';

interface StatsViewProps {
  reports: RefreshReport[];
}

export function StatsView({ reports }: StatsViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selectedReport = useMemo(() => {
    if (reports.length === 0) {
      return null;
    }

    if (!selectedId) {
      return reports[reports.length - 1] ?? null;
    }

    return reports.find((report) => report.id === selectedId) ?? reports[reports.length - 1] ?? null;
  }, [reports, selectedId]);

  if (!selectedReport) {
    return <Text c="dimmed">No refreshes have run. Click Refresh on the Discover tab to start.</Text>;
  }

  return (
    <Stack>
      <Select
        label="Refresh run"
        value={selectedReport.id}
        onChange={setSelectedId}
        data={reports
          .slice()
          .reverse()
          .map((report) => ({
            value: report.id,
            label: `${dayjs(report.startedAt).format('YYYY-MM-DD HH:mm:ss')} • ${report.durationMs} ms`,
          }))}
      />

      <Stack gap="xs">
        <Badge variant="light">{selectedReport.totals.sourcesAttempted} sources</Badge>
        <Badge variant="light">{selectedReport.totals.afterDedupe} events</Badge>
        <Badge variant="light">{selectedReport.totals.embeddedNew} embedded</Badge>
        <Badge variant="light">{selectedReport.durationMs} ms</Badge>
      </Stack>

      <Card withBorder>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Source</Table.Th>
              <Table.Th>City</Table.Th>
              <Table.Th>Status</Table.Th>
              <Table.Th>HTTP</Table.Th>
              <Table.Th>Bytes</Table.Th>
              <Table.Th>Raw → Filtered</Table.Th>
              <Table.Th>Duration</Table.Th>
              <Table.Th>Proxy</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {selectedReport.sources.map((source) => (
              <Table.Tr key={source.sourceId}>
                <Table.Td>{source.sourceName}</Table.Td>
                <Table.Td>{source.city}</Table.Td>
                <Table.Td>{source.ok ? 'ok' : 'error'}</Table.Td>
                <Table.Td>{source.httpStatus ?? '—'}</Table.Td>
                <Table.Td>{source.rawBytes ?? '—'}</Table.Td>
                <Table.Td>
                  {(source.rawEvents ?? 0).toString()} → {(source.filteredEvents ?? 0).toString()}
                </Table.Td>
                <Table.Td>{source.durationMs} ms</Table.Td>
                <Table.Td>{source.proxyUsed ?? 'direct'}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>

      <Text size="sm" c="dimmed">
        Stats are kept for the last 10 refreshes.
      </Text>
    </Stack>
  );
}

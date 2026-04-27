import { AppShell, Container, Group, Tabs, Text, Title } from '@mantine/core';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshButton } from './components/RefreshButton';
import { ACTIVE_TAB_KEY } from './config/constants';
import { db } from './lib/db';
import { useLiveValue } from './lib/live';
import { loadSettings } from './lib/settings';
import { DiscoverView } from './views/DiscoverView';
import { SettingsView } from './views/SettingsView';
import { StatsView } from './views/StatsView';
import { TrackedView } from './views/TrackedView';
import type { Event, LiveRefreshRun, RefreshReport, SourceRunResult, TrackedRecord } from './types';

type TopLevelTab = 'discover' | 'tracked' | 'stats' | 'settings';
const SAFE_AREA_TOP = 'env(safe-area-inset-top, 0px)';
const HEADER_HEIGHT = `calc(72px + ${SAFE_AREA_TOP})`;

export default function App() {
  const [activeTab, setActiveTab] = useState<TopLevelTab>(() => {
    const cached = localStorage.getItem(ACTIVE_TAB_KEY) as TopLevelTab | null;
    return cached ?? 'discover';
  });
  const [settings, setSettings] = useState(loadSettings);
  const [now, setNow] = useState(() => Date.now());
  const [liveRun, setLiveRun] = useState<LiveRefreshRun | null>(null);

  const events = useLiveValue<Event[]>(() => db.events.toArray(), []);
  const tracked = useLiveValue<TrackedRecord[]>(() => db.tracked.toArray(), []);
  const reports = useLiveValue<RefreshReport[]>(() => db.reports.orderBy('startedAt').toArray(), []);

  const trackedIds = useMemo(() => new Set(tracked.map((record) => record.eventId)), [tracked]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNow(Date.now());
    }, 60_000);

    return () => window.clearInterval(interval);
  }, []);

  const onToggleTrack = useCallback(async (eventId: string, nextTracked: boolean) => {
    if (nextTracked) {
      await db.tracked.put({ eventId, trackedAt: Date.now() });
    } else {
      await db.tracked.delete(eventId);
    }
  }, []);

  const lastRefreshLabel = useMemo(() => {
    if (!settings.lastRefreshAt) {
      return 'Never refreshed';
    }

    const minutes = Math.max(1, Math.round((now - settings.lastRefreshAt) / 60000));
    return `Last refreshed ${minutes} min ago`;
  }, [now, settings.lastRefreshAt]);

  const onTabChange = useCallback((value: string | null) => {
    if (!value) {
      return;
    }

    const next = value as TopLevelTab;
    setActiveTab(next);
    localStorage.setItem(ACTIVE_TAB_KEY, next);
  }, []);

  const onRunStart = useCallback((runId: string, startedAt: number) => {
    setLiveRun({ id: runId, startedAt, sources: [] });
  }, []);

  const onRunUpdate = useCallback((runId: string, result: SourceRunResult) => {
    if (!runId) {
      return;
    }

    setLiveRun((previous) => {
      if (!previous || previous.id !== runId) {
        return { id: runId, startedAt: Date.now(), sources: [result] };
      }

      const nextMap = new Map(previous.sources.map((item) => [item.sourceId, item]));
      nextMap.set(result.sourceId, result);
      return {
        ...previous,
        sources: Array.from(nextMap.values()).sort((a, b) => a.sourceName.localeCompare(b.sourceName)),
      };
    });
  }, []);

  const onRunEnd = useCallback((runId: string) => {
    setLiveRun((previous) => {
      if (!previous || previous.id !== runId) {
        return previous;
      }
      return null;
    });
  }, []);

  return (
    <AppShell padding="md" header={{ height: HEADER_HEIGHT }}>
      <AppShell.Header style={{ paddingTop: SAFE_AREA_TOP }}>
        <Container h="100%">
          <Group h="100%" justify="space-between">
            <div>
              <Title order={3}>Cascade Nights</Title>
              <Text size="sm" c="dimmed">
                {lastRefreshLabel}
              </Text>
            </div>
            {activeTab !== 'settings' ? (
              <RefreshButton
                settings={settings}
                onSettingsRefresh={() => setSettings(loadSettings())}
                onRunStart={onRunStart}
                onRunUpdate={onRunUpdate}
                onRunEnd={onRunEnd}
              />
            ) : null}
          </Group>
        </Container>
      </AppShell.Header>

      <AppShell.Main>
        <Container pb={100}>
          <Tabs value={activeTab} onChange={onTabChange}>
            <Tabs.List>
              <Tabs.Tab value="discover">Discover</Tabs.Tab>
              <Tabs.Tab value="tracked">Tracked</Tabs.Tab>
              <Tabs.Tab value="stats">Stats</Tabs.Tab>
              <Tabs.Tab value="settings">Settings</Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="discover" pt="md">
              <DiscoverView
                events={events}
                trackedIds={trackedIds}
                onToggleTrack={onToggleTrack}
                openaiApiKey={settings.openaiApiKey}
              />
            </Tabs.Panel>
            <Tabs.Panel value="tracked" pt="md">
              <TrackedView events={events} trackedIds={trackedIds} onToggleTrack={onToggleTrack} />
            </Tabs.Panel>
            <Tabs.Panel value="stats" pt="md">
              <StatsView reports={reports} liveRun={liveRun} />
            </Tabs.Panel>
            <Tabs.Panel value="settings" pt="md">
              <SettingsView settings={settings} onSettingsChange={setSettings} />
            </Tabs.Panel>
          </Tabs>
        </Container>
      </AppShell.Main>
    </AppShell>
  );
}

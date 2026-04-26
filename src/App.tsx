import { AppShell, Container, Group, Tabs, Text, Title } from '@mantine/core';
import { useMutation } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshButton } from './components/RefreshButton';
import { ACTIVE_TAB_KEY } from './config/constants';
import { db } from './lib/db';
import { useLiveValue } from './lib/live';
import { runRefresh } from './lib/refresh';
import { loadSettings } from './lib/settings';
import { DiscoverView } from './views/DiscoverView';
import { SettingsView } from './views/SettingsView';
import { StatsView } from './views/StatsView';
import { TrackedView } from './views/TrackedView';
import type { Event, RefreshReport, TrackedRecord } from './types';

type TopLevelTab = 'discover' | 'tracked' | 'stats' | 'settings';

export default function App() {
  const [activeTab, setActiveTab] = useState<TopLevelTab>(() => {
    const cached = localStorage.getItem(ACTIVE_TAB_KEY) as TopLevelTab | null;
    return cached ?? 'discover';
  });
  const [settings, setSettings] = useState(loadSettings);
  const [now, setNow] = useState(() => Date.now());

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

  const refreshMutation = useMutation({
    mutationFn: () => runRefresh({ settings }),
    onSuccess: () => {
      setSettings(loadSettings());
    },
  });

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

  return (
    <AppShell padding="md" header={{ height: 72 }}>
      <AppShell.Header>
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
                isRefreshing={refreshMutation.isPending}
                onClick={() => refreshMutation.mutate()}
              />
            ) : null}
          </Group>
        </Container>
      </AppShell.Header>

      <AppShell.Main>
        <Container>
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
                geminiApiKey={settings.geminiApiKey}
              />
            </Tabs.Panel>
            <Tabs.Panel value="tracked" pt="md">
              <TrackedView events={events} trackedIds={trackedIds} onToggleTrack={onToggleTrack} />
            </Tabs.Panel>
            <Tabs.Panel value="stats" pt="md">
              <StatsView reports={reports} />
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

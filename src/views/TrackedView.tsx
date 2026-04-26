import { Stack, Tabs, Text } from '@mantine/core';
import { useMemo } from 'react';
import { EventList } from '../components/EventList';
import { TrackedCalendar } from '../components/TrackedCalendar';
import type { Event } from '../types';

interface TrackedViewProps {
  events: Event[];
  trackedIds: Set<string>;
  onToggleTrack: (eventId: string, nextTracked: boolean) => void;
}

export function TrackedView({ events, trackedIds, onToggleTrack }: TrackedViewProps) {
  const trackedEvents = useMemo(
    () => events.filter((event) => trackedIds.has(event.id)).sort((a, b) => a.startUtc.localeCompare(b.startUtc)),
    [events, trackedIds],
  );

  if (trackedEvents.length === 0) {
    return <Text c="dimmed">No tracked events yet. Track an event from Discover.</Text>;
  }

  return (
    <Stack>
      <Tabs defaultValue="list">
        <Tabs.List>
          <Tabs.Tab value="list">List</Tabs.Tab>
          <Tabs.Tab value="calendar">Calendar</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="list" pt="md">
          <EventList events={trackedEvents} trackedIds={trackedIds} onToggleTrack={onToggleTrack} />
        </Tabs.Panel>

        <Tabs.Panel value="calendar" pt="md">
          <TrackedCalendar events={trackedEvents} onToggleTrack={onToggleTrack} />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}

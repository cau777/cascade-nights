import { Chip, Group, Stack, Text } from '@mantine/core';
import { useMemo, useState } from 'react';
import type { City, Event } from '../types';
import { EventList } from '../components/EventList';

interface DiscoverViewProps {
  events: Event[];
  trackedIds: Set<string>;
  onToggleTrack: (eventId: string, nextTracked: boolean) => void;
}

function toggleCity(prev: City[], city: City, checked: boolean): City[] {
  if (checked) {
    if (prev.includes(city)) {
      return prev;
    }
    return [...prev, city];
  }

  return prev.filter((value) => value !== city);
}

export function DiscoverView({ events, trackedIds, onToggleTrack }: DiscoverViewProps) {
  const [selectedCities, setSelectedCities] = useState<City[]>(['vancouver', 'seattle']);

  const filteredEvents = useMemo(
    () =>
      events
        .filter((event) => selectedCities.includes(event.city))
        .sort((a, b) => a.startUtc.localeCompare(b.startUtc)),
    [events, selectedCities],
  );

  return (
    <Stack>
      <Group>
        <Chip
          checked={selectedCities.includes('vancouver')}
          onChange={(checked) => setSelectedCities((prev) => toggleCity(prev, 'vancouver', checked))}
        >
          Vancouver
        </Chip>
        <Chip
          checked={selectedCities.includes('seattle')}
          onChange={(checked) => setSelectedCities((prev) => toggleCity(prev, 'seattle', checked))}
        >
          Seattle
        </Chip>
      </Group>

      {events.length === 0 ? (
        <Text c="dimmed">Hit Refresh to load events.</Text>
      ) : filteredEvents.length === 0 ? (
        <Text c="dimmed">No events match. Try a different search.</Text>
      ) : (
        <EventList events={filteredEvents} trackedIds={trackedIds} onToggleTrack={onToggleTrack} />
      )}
    </Stack>
  );
}

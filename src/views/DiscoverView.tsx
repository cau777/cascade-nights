import { Chip, Group, Loader, Stack, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { EventList } from '../components/EventList';
import { SearchBar } from '../components/SearchBar';
import { searchEvents } from '../lib/search';
import type { City, Event } from '../types';

interface DiscoverViewProps {
  events: Event[];
  trackedIds: Set<string>;
  onToggleTrack: (eventId: string, nextTracked: boolean) => void;
  openaiApiKey: string;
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

export function DiscoverView({ events, trackedIds, onToggleTrack, openaiApiKey }: DiscoverViewProps) {
  const [selectedCities, setSelectedCities] = useState<City[]>(['vancouver', 'seattle']);
  const [query, setQuery] = useState('');

  const normalizedQuery = query.trim();
  const queryResult = useQuery({
    queryKey: ['search-events', normalizedQuery, selectedCities.join(','), events.length, openaiApiKey.length],
    queryFn: () =>
      searchEvents({
        events,
        query: normalizedQuery,
        cities: selectedCities,
        openaiApiKey,
      }),
  });

  const onQueryChange = useCallback((value: string) => {
    setQuery(value);
  }, []);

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

      <SearchBar value={query} onChange={onQueryChange} />

      {queryResult.isLoading ? <Loader size="sm" /> : null}

      {events.length === 0 ? (
        <Text c="dimmed">Hit Refresh to load events.</Text>
      ) : (queryResult.data ?? []).length === 0 ? (
        <Text c="dimmed">No events match. Try a different search.</Text>
      ) : (
        <EventList events={queryResult.data ?? []} trackedIds={trackedIds} onToggleTrack={onToggleTrack} />
      )}
    </Stack>
  );
}

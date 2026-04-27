import { Button, Chip, Group, Loader, Stack, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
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

const PAGE_SIZE = 20;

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
  const [page, setPage] = useState(1);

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
    setPage(1);
  }, []);

  const filteredEvents = queryResult.data ?? [];
  const totalPages = Math.max(1, Math.ceil(filteredEvents.length / PAGE_SIZE));

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const pagedEvents = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredEvents.slice(start, start + PAGE_SIZE);
  }, [filteredEvents, page]);

  const shownStart = filteredEvents.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const shownEnd = Math.min(page * PAGE_SIZE, filteredEvents.length);

  const onCityToggle = useCallback((city: City, checked: boolean) => {
    setSelectedCities((prev) => toggleCity(prev, city, checked));
    setPage(1);
  }, []);

  const onPrevPage = useCallback(() => {
    setPage((prev) => Math.max(1, prev - 1));
  }, []);

  const onNextPage = useCallback(() => {
    setPage((prev) => Math.min(totalPages, prev + 1));
  }, [totalPages]);

  return (
    <Stack>
      <Group>
        <Chip
          checked={selectedCities.includes('vancouver')}
          onChange={(checked) => onCityToggle('vancouver', checked)}
        >
          Vancouver
        </Chip>
        <Chip
          checked={selectedCities.includes('seattle')}
          onChange={(checked) => onCityToggle('seattle', checked)}
        >
          Seattle
        </Chip>
      </Group>

      <SearchBar value={query} onChange={onQueryChange} />

      {queryResult.isLoading ? <Loader size="sm" /> : null}

      {events.length === 0 ? (
        <Text c="dimmed">Hit Refresh to load events.</Text>
      ) : filteredEvents.length === 0 ? (
        <Text c="dimmed">No events match. Try a different search.</Text>
      ) : (
        <>
          <Group justify="space-between" align="center">
            <Text size="sm" c="dimmed">
              Showing {shownStart}-{shownEnd} of {filteredEvents.length}
            </Text>
            {totalPages > 1 ? (
              <Group gap="xs">
                <Button size="xs" variant="default" onClick={onPrevPage} disabled={page === 1}>
                  Previous
                </Button>
                <Text size="sm">
                  {page} / {totalPages}
                </Text>
                <Button size="xs" variant="default" onClick={onNextPage} disabled={page === totalPages}>
                  Next
                </Button>
              </Group>
            ) : null}
          </Group>
          <EventList events={pagedEvents} trackedIds={trackedIds} onToggleTrack={onToggleTrack} />
          {totalPages > 1 ? (
            <Group justify="center" gap="xs">
              <Button size="xs" variant="default" onClick={onPrevPage} disabled={page === 1}>
                Previous
              </Button>
              <Text size="sm">
                {page} / {totalPages}
              </Text>
              <Button size="xs" variant="default" onClick={onNextPage} disabled={page === totalPages}>
                Next
              </Button>
            </Group>
          ) : null}
        </>
      )}
    </Stack>
  );
}

import { Button, Chip, Collapse, Divider, Group, Loader, Select, Stack, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { EventList } from '../components/EventList';
import { SOURCES } from '../config/sources';
import { SearchBar } from '../components/SearchBar';
import { searchEvents } from '../lib/search';
import { dayjs } from '../lib/time';
import type { City, Event } from '../types';

interface DiscoverViewProps {
  events: Event[];
  trackedIds: Set<string>;
  onToggleTrack: (eventId: string, nextTracked: boolean) => void;
  openaiApiKey: string;
}

const PAGE_SIZE = 10;
type DateFilter = 'all' | 'today' | 'tomorrow' | 'this_weekend' | 'next_weekend';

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
  const [selectedCities, setSelectedCities] = useState<City[]>(['vancouver']);
  const [query, setQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [venueFilter, setVenueFilter] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<string | null>(null);
  const [moreOptionsOpened, setMoreOptionsOpened] = useState(false);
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

  const filteredEvents = useMemo(() => {
    const searched = queryResult.data ?? [];
    let byDate = searched;

    const now = dayjs();
    const startOfToday = now.startOf('day');
    const endOfToday = now.endOf('day');

    if (dateFilter === 'today') {
      byDate = searched.filter((event) => {
        const start = dayjs(event.startUtc);
        return start.isAfter(startOfToday.subtract(1, 'millisecond')) && start.isBefore(endOfToday.add(1, 'millisecond'));
      });
    } else if (dateFilter === 'tomorrow') {
      const target = now.add(1, 'day');
      const start = target.startOf('day');
      const end = target.endOf('day');
      byDate = searched.filter((event) => {
        const value = dayjs(event.startUtc);
        return value.isAfter(start.subtract(1, 'millisecond')) && value.isBefore(end.add(1, 'millisecond'));
      });
    } else if (dateFilter === 'this_weekend' || dateFilter === 'next_weekend') {
      const fridayThisWeek = now.day() <= 5 ? now.day(5) : now.add(1, 'week').day(5);
      const weekendStart =
        dateFilter === 'this_weekend' ? fridayThisWeek.startOf('day') : fridayThisWeek.add(1, 'week').startOf('day');
      const weekendEnd = weekendStart.add(2, 'day').endOf('day');
      byDate = searched.filter((event) => {
        const start = dayjs(event.startUtc);
        return start.isAfter(weekendStart.subtract(1, 'millisecond')) && start.isBefore(weekendEnd.add(1, 'millisecond'));
      });
    }

    if (!venueFilter) {
      if (!sourceFilter) {
        return byDate;
      }

      return byDate.filter((event) => event.sources.includes(sourceFilter));
    }

    const byVenue = byDate.filter((event) => event.venue === venueFilter);
    if (!sourceFilter) {
      return byVenue;
    }

    return byVenue.filter((event) => event.sources.includes(sourceFilter));
  }, [dateFilter, queryResult.data, sourceFilter, venueFilter]);

  const venueOptions = useMemo(() => {
    const seen = new Set<string>();
    const venues = events
      .filter((event) => selectedCities.includes(event.city))
      .map((event) => event.venue.trim())
      .filter((venue) => {
        if (!venue || seen.has(venue)) {
          return false;
        }
        seen.add(venue);
        return true;
      })
      .sort((a, b) => a.localeCompare(b));

    return venues.map((venue) => ({ value: venue, label: venue }));
  }, [events, selectedCities]);

  const sourceOptions = useMemo(() => {
    const sourceNameById = new Map(SOURCES.map((source) => [source.id, source.name]));
    const seen = new Set<string>();
    const ids = events
      .filter((event) => selectedCities.includes(event.city))
      .flatMap((event) => event.sources)
      .filter((sourceId) => {
        if (!sourceId || seen.has(sourceId)) {
          return false;
        }
        seen.add(sourceId);
        return true;
      })
      .sort((a, b) => {
        const aName = sourceNameById.get(a) ?? a;
        const bName = sourceNameById.get(b) ?? b;
        return aName.localeCompare(bName);
      });

    return ids.map((sourceId) => ({
      value: sourceId,
      label: sourceNameById.get(sourceId) ?? sourceId,
    }));
  }, [events, selectedCities]);

  useEffect(() => {
    if (!venueFilter) {
      return;
    }

    if (!venueOptions.some((option) => option.value === venueFilter)) {
      setVenueFilter(null);
    }
  }, [venueFilter, venueOptions]);

  useEffect(() => {
    if (!sourceFilter) {
      return;
    }

    if (!sourceOptions.some((option) => option.value === sourceFilter)) {
      setSourceFilter(null);
    }
  }, [sourceFilter, sourceOptions]);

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

  const onDateFilterChange = useCallback((next: DateFilter) => {
    setDateFilter(next);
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
      <Title order={5}>Cities</Title>
      <Group gap='sm'>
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

      <Title order={5}>Search</Title>
      <SearchBar value={query} onChange={onQueryChange} />

      <Title order={5}>Dates</Title>
      <Group gap='sm'>
        <Chip checked={dateFilter === 'all'} onChange={() => onDateFilterChange('all')}>
          All Dates
        </Chip>
        <Chip checked={dateFilter === 'today'} onChange={() => onDateFilterChange('today')}>
          Today
        </Chip>
        <Chip checked={dateFilter === 'tomorrow'} onChange={() => onDateFilterChange('tomorrow')}>
          Tomorrow
        </Chip>
        <Chip checked={dateFilter === 'this_weekend'} onChange={() => onDateFilterChange('this_weekend')}>
          This Weekend
        </Chip>
        <Chip checked={dateFilter === 'next_weekend'} onChange={() => onDateFilterChange('next_weekend')}>
          Next Weekend
        </Chip>
      </Group>

      <Button variant="subtle" onClick={() => setMoreOptionsOpened((opened) => !opened)}>
        {moreOptionsOpened ? 'Hide more options' : 'More options'}
      </Button>
      <Collapse expanded={moreOptionsOpened}>
        <Select
          label="Venue"
          placeholder="All venues"
          clearable
          value={venueFilter}
          onChange={(value) => {
            setVenueFilter(value);
            setPage(1);
          }}
          data={venueOptions}
          searchable
        />
        <Select
          label="Source"
          placeholder="All sources"
          clearable
          value={sourceFilter}
          onChange={(value) => {
            setSourceFilter(value);
            setPage(1);
          }}
          data={sourceOptions}
          searchable
        />
      </Collapse>

      <Divider my="md" />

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

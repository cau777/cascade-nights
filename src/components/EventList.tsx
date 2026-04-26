import { Stack } from '@mantine/core';
import type { Event } from '../types';
import { EventCard } from './EventCard';

interface EventListProps {
  events: Event[];
  trackedIds?: Set<string>;
  onToggleTrack?: (eventId: string, nextTracked: boolean) => void;
}

export function EventList({ events, trackedIds, onToggleTrack }: EventListProps) {
  return (
    <Stack>
      {events.map((event) => (
        <EventCard
          key={event.id}
          event={event}
          tracked={Boolean(trackedIds?.has(event.id))}
          onToggleTrack={onToggleTrack}
        />
      ))}
    </Stack>
  );
}

import { Button, Group, Modal, Stack, Text, Title } from '@mantine/core';
import { useDisclosure, useMediaQuery } from '@mantine/hooks';
import { MobileMonthView, MonthView, type ScheduleEventData } from '@mantine/schedule';
import { useMemo, useState } from 'react';
import type { Event } from '../types';
import { dayjs } from '../lib/time';

interface TrackedCalendarProps {
  events: Event[];
  onToggleTrack: (eventId: string, nextTracked: boolean) => void;
}

const CITY_COLORS = {
  vancouver: 'cyan',
  seattle: 'grape',
} as const;

function toScheduleDate(value: string): string {
  return dayjs(value).format('YYYY-MM-DD HH:mm:ss');
}

export function TrackedCalendar({ events, onToggleTrack }: TrackedCalendarProps) {
  const [opened, { open, close }] = useDisclosure(false);
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [date, setDate] = useState(dayjs().startOf('month').format('YYYY-MM-DD HH:mm:ss'));
  const isMobile = useMediaQuery('(max-width: 767px)');

  const scheduleEvents = useMemo<ScheduleEventData[]>(
    () =>
      events.map((event) => ({
        id: event.id,
        title: event.title,
        start: toScheduleDate(event.startUtc),
        end: toScheduleDate(event.endUtc ?? dayjs(event.startUtc).add(2, 'hour').toISOString()),
        color: CITY_COLORS[event.city],
        payload: event,
      })),
    [events],
  );

  const handleEventClick = (scheduleEvent: ScheduleEventData) => {
    const event = scheduleEvent.payload as Event | undefined;
    if (!event) {
      return;
    }

    setSelectedEvent(event);
    open();
  };

  return (
    <>
      {isMobile ? (
        <MobileMonthView date={date} onDateChange={setDate} events={scheduleEvents} onEventClick={handleEventClick} />
      ) : (
        <MonthView
          date={date}
          onDateChange={setDate}
          events={scheduleEvents}
          onEventClick={handleEventClick}
          withHeader
        />
      )}

      <Modal opened={opened} onClose={close} title={selectedEvent?.title ?? 'Event'}>
        {selectedEvent ? (
          <Stack>
            <Title order={5}>{selectedEvent.venue}</Title>
            <Text size="sm" c="dimmed">
              {dayjs(selectedEvent.startUtc).format('ddd, MMM D • h:mm A')} • {selectedEvent.city}
            </Text>
            {selectedEvent.description ? <Text size="sm">{selectedEvent.description}</Text> : null}
            <Group justify="space-between">
              {selectedEvent.url ? (
                <Button component="a" href={selectedEvent.url} target="_blank" rel="noreferrer" variant="default">
                  Open source
                </Button>
              ) : (
                <span />
              )}
              <Button
                color="red"
                onClick={() => {
                  onToggleTrack(selectedEvent.id, false);
                  close();
                }}
              >
                Untrack
              </Button>
            </Group>
          </Stack>
        ) : null}
      </Modal>
    </>
  );
}

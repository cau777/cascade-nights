import { ActionIcon, Badge, Button, Card, Group, Image, Stack, Text, Title } from '@mantine/core';
import { IconExternalLink } from '@tabler/icons-react';
import type { Event } from '../types';
import { dayjs } from '../lib/time';

interface EventCardProps {
  event: Event;
  tracked?: boolean;
  onToggleTrack?: (eventId: string, nextTracked: boolean) => void;
}

export function EventCard({ event, tracked = false, onToggleTrack }: EventCardProps) {
  return (
    <Card withBorder>
      <Group align="flex-start" wrap="nowrap" gap="md">
        {event.imageUrl ? (
          <Image
            src={event.imageUrl}
            alt={event.title}
            w={96}
            h={96}
            radius="sm"
            fit="cover"
            loading="lazy"
            style={{ flex: '0 0 96px' }}
          />
        ) : null}

        <Stack gap="sm" style={{ flex: 1, minWidth: 0 }}>
          <Group justify="space-between" align="flex-start" wrap="nowrap">
            <div style={{ minWidth: 0 }}>
              <Title order={5}>{event.title}</Title>
              <Text size="sm" c="dimmed">
                {event.venue} • {event.city}
              </Text>
              <Text size="sm" c="dimmed">
                {dayjs(event.startUtc).format('ddd, MMM D • h:mm A')}
              </Text>
            </div>
            {event.url ? (
              <ActionIcon component="a" href={event.url} target="_blank" rel="noreferrer" variant="subtle">
                <IconExternalLink size={16} />
              </ActionIcon>
            ) : null}
          </Group>

          <Group gap="xs">
            {event.genre ? <Badge variant="light">{event.genre}</Badge> : null}
            {event.sources.map((sourceId) => (
              <Badge key={sourceId} variant="dot">
                {sourceId}
              </Badge>
            ))}
          </Group>

          <Group justify="flex-end">
            <Button
              size="xs"
              variant={tracked ? 'filled' : 'default'}
              onClick={() => onToggleTrack?.(event.id, !tracked)}
            >
              {tracked ? 'Untrack' : 'Track'}
            </Button>
          </Group>
        </Stack>
      </Group>
    </Card>
  );
}

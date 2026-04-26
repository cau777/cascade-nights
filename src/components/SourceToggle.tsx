import { Group, Switch, Text } from '@mantine/core';

interface SourceToggleProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function SourceToggle({ label, description, checked, onChange }: SourceToggleProps) {
  return (
    <Group justify="space-between" align="center" wrap="nowrap">
      <div>
        <Text size="sm">{label}</Text>
        {description ? (
          <Text size="xs" c="dimmed">
            {description}
          </Text>
        ) : null}
      </div>
      <Switch checked={checked} onChange={(event) => onChange(event.currentTarget.checked)} />
    </Group>
  );
}

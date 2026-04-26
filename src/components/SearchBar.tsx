import { TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useEffect, useState } from 'react';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
}

export function SearchBar({ value, onChange }: SearchBarProps) {
  const [localValue, setLocalValue] = useState(value);
  const [debounced] = useDebouncedValue(localValue, 250);

  useEffect(() => {
    onChange(debounced);
  }, [debounced, onChange]);

  return (
    <TextInput
      label="Search"
      placeholder="Try rock shows, comedy, tonight, this weekend"
      value={localValue}
      onChange={(event) => setLocalValue(event.currentTarget.value)}
    />
  );
}

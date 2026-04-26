import { Button, Group, PasswordInput, Stack, Text } from '@mantine/core';
import { useState } from 'react';

interface ApiKeyFieldProps {
  label: string;
  value: string;
  maskedValue: string;
  onSave: (value: string) => void;
  onTest: (value: string) => Promise<void>;
}

export function ApiKeyField({ label, value, maskedValue, onSave, onTest }: ApiKeyFieldProps) {
  const [draft, setDraft] = useState(value);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  const onSaveClick = () => {
    onSave(draft.trim());
    setTestResult('Saved');
  };

  const onTestClick = async () => {
    setIsTesting(true);
    setTestResult(null);

    try {
      await onTest(draft.trim());
      setTestResult('OK');
    } catch (error) {
      setTestResult(error instanceof Error ? error.message : 'Test failed');
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <Stack gap="xs">
      <PasswordInput
        label={label}
        placeholder="Paste API key"
        value={draft}
        onChange={(event) => setDraft(event.currentTarget.value)}
      />
      <Group justify="space-between" align="center">
        <Text size="sm" c="dimmed">
          Saved: {maskedValue || 'not set'}
        </Text>
        <Group gap="xs">
          <Button size="xs" variant="default" onClick={onSaveClick}>
            Save
          </Button>
          <Button size="xs" loading={isTesting} onClick={onTestClick}>
            Test
          </Button>
        </Group>
      </Group>
      {testResult ? (
        <Text size="sm" c={testResult === 'OK' ? 'teal' : 'orange'}>
          {testResult}
        </Text>
      ) : null}
    </Stack>
  );
}

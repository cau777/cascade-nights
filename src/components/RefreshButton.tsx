import { Button } from '@mantine/core';

interface RefreshButtonProps {
  isRefreshing: boolean;
  onClick: () => void;
}

export function RefreshButton({ isRefreshing, onClick }: RefreshButtonProps) {
  return (
    <Button loading={isRefreshing} onClick={onClick}>
      Refresh
    </Button>
  );
}

import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';

export function useLiveValue<T>(query: () => Promise<T>, initial: T): T {
  const [value, setValue] = useState<T>(initial);

  useEffect(() => {
    const subscription = liveQuery(query).subscribe({
      next: (nextValue) => setValue(nextValue),
      error: () => setValue(initial),
    });

    return () => subscription.unsubscribe();
  }, [query, initial]);

  return value;
}

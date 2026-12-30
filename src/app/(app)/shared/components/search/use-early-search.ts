import { useEffect, useState } from 'react';

import { takeEarlySearch } from '../../lib/early-search';

export function useEarlySearch({
  value,
  restore,
  submit,
}: {
  value: string;
  restore: (typed: string) => void;
  submit: () => void;
}) {
  const [waiting, setWaiting] = useState<string | null>(null);

  useEffect(() => {
    const held = takeEarlySearch();
    if (!held || held.typed === null) return;
    restore(held.typed);
    if (held.submit) setWaiting(held.typed);
  }, []);

  useEffect(() => {
    if (waiting === null || value !== waiting) return;
    setWaiting(null);
    submit();
  }, [waiting, value]);
}

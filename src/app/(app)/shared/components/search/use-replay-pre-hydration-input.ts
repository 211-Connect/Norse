import { useEffect, useState } from 'react';

import { type EarlySearch, takeEarlySearch } from '../../lib/early-search';

export function useReplayPreHydrationInput({
  value,
  restore,
  submit,
}: {
  value: string;
  restore: (typed: string) => void;
  submit: () => void;
}) {
  const [pending, setPending] = useState<EarlySearch | null>(null);

  useEffect(() => {
    const held = takeEarlySearch();
    if (!held) return;
    if (held.typed !== null) restore(held.typed);
    if (held.submit) setPending(held);
  }, []);

  useEffect(() => {
    if (!pending) return;
    if (pending.typed !== null && value !== pending.typed) return;
    setPending(null);
    submit();
  }, [pending, value]);
}

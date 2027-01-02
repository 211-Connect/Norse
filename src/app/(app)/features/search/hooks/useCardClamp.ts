import { cn } from '@/app/(app)/shared/lib/utils';

import { useCardOpen } from './useCardOpen';

const LINES = { 3: 'line-clamp-3', 4: 'line-clamp-4' } as const;

export function useCardClamp(cardId: string, lines: keyof typeof LINES) {
  const [isOpen] = useCardOpen(cardId);
  return cn('card-clamp', !isOpen && [LINES[lines], 'print:line-clamp-none']);
}

'use client';

import { useState } from 'react';

import { cn } from '@/app/(app)/shared/lib/utils';

import { Datum } from '../../../resource/components/datum';
import { useCardOpen } from '../../hooks/useCardOpen';
import { useCompactCard } from './compact-card-context';
import { SearchCardComponentProps } from './types';

export function DescriptionComponent({ result }: SearchCardComponentProps) {
  const description = result?.summary ?? result.description;
  const compact = useCompactCard();
  const [expanded, setExpanded] = useState(false);
  const [isCardOpen] = useCardOpen(result._id);

  if (!description) {
    return null;
  }

  if (!compact) return <Datum description={description} />;

  const toggle = () => setExpanded((open) => !open);
  return (
    <div
      role="button"
      tabIndex={0}
      aria-expanded={expanded}
      data-testid="card-description"
      className={cn(
        'cursor-pointer text-left',
        !expanded && !isCardOpen && 'line-clamp-2',
      )}
      onClick={toggle}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        toggle();
      }}
    >
      <Datum description={description} className="py-0" />
    </div>
  );
}

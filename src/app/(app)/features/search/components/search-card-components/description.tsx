'use client';

import { cn } from '@/app/(app)/shared/lib/utils';

import { Datum } from '../../../resource/components/datum';
import { useCardOpen } from '../../hooks/useCardOpen';
import { useCompactCard } from './compact-card-context';
import { SearchCardComponentProps } from './types';

export function DescriptionComponent({ result }: SearchCardComponentProps) {
  const description = result?.summary ?? result.description;
  const compact = useCompactCard();
  const [isCardOpen] = useCardOpen(result._id);

  if (!description) {
    return null;
  }

  if (!compact) return <Datum description={description} />;

  return (
    <div
      data-testid="card-description"
      className={cn(!isCardOpen && 'line-clamp-2')}
    >
      <Datum description={description} className="py-0" />
    </div>
  );
}

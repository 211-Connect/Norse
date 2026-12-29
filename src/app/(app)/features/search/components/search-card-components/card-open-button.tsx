'use client';

import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { buttonVariants } from '@/app/(app)/shared/components/ui/button';
import { keepTitleShown } from '@/app/(app)/shared/lib/scroll-to-result';
import { cn } from '@/app/(app)/shared/lib/utils';

import { detailsIdOf, useCardOpen } from '../../hooks/useCardOpen';
import { keepInPlace } from '../../utils/keep-in-place';

export function CardOpenButton({
  cardId,
  name,
  className,
}: {
  cardId: string;
  name: string;
  className?: string;
}) {
  const { t } = useTranslation('common');
  const [isOpen, setOpenCardId] = useCardOpen(cardId);

  return (
    <button
      type="button"
      data-card-toggle
      className={cn(buttonVariants({ variant: 'highlight' }), className)}
      aria-expanded={isOpen}
      aria-controls={isOpen ? detailsIdOf(cardId) : undefined}
      onClick={(event) => {
        const button = event.currentTarget;
        const toggle = () =>
          keepInPlace(
            button,
            () => button.getBoundingClientRect().top,
            () => setOpenCardId(isOpen ? null : cardId),
          );
        const card = document.getElementById(cardId);
        if (!isOpen && card?.contains(button)) keepTitleShown(card, toggle);
        else toggle();
      }}
    >
      {isOpen
        ? t('call_to_action.less_info', { defaultValue: 'Less info' })
        : t('call_to_action.more_info', { defaultValue: 'More info' })}
      <ChevronDown
        className={cn('size-4 shrink-0', isOpen && 'rotate-180')}
        aria-hidden="true"
      />
      <span className="sr-only">: {name}</span>
    </button>
  );
}

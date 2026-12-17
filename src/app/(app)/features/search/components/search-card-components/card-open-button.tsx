'use client';

import { useTranslation } from 'react-i18next';

import { cn } from '@/app/(app)/shared/lib/utils';

import { detailsIdOf, useCardOpen } from '../../hooks/useCardOpen';
import { keepInPlace } from '../../utils/keep-in-place';

export function CardOpenButton({
  cardId,
  name,
}: {
  cardId: string;
  name: string;
}) {
  const { t } = useTranslation('common');
  const [isOpen, setOpenCardId] = useCardOpen(cardId);
  const text = isOpen
    ? t('call_to_action.see_less', { defaultValue: 'See less' })
    : t('call_to_action.click_for_more', {
        defaultValue: 'Click to show more',
      });
  const touchText = t('call_to_action.tap_for_more', {
    defaultValue: 'Tap to show more',
  });

  return (
    <button
      type="button"
      data-card-toggle
      className={cn(
        'text-primary min-h-6 self-start text-sm font-semibold underline-offset-2 hover:underline',
        isOpen
          ? 'sr-only focus-visible:not-sr-only'
          : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100',
      )}
      aria-expanded={isOpen}
      aria-controls={isOpen ? detailsIdOf(cardId) : undefined}
      aria-label={`${text}: ${name}`}
      onClick={(event) => {
        const button = event.currentTarget;
        keepInPlace(
          button,
          () => button.getBoundingClientRect().top,
          () => setOpenCardId(isOpen ? null : cardId),
        );
      }}
    >
      {isOpen ? (
        text
      ) : (
        <>
          <span className="[@media(hover:none)]:hidden">{text}</span>
          <span className="hidden [@media(hover:none)]:inline">
            {touchText}
          </span>
        </>
      )}
    </button>
  );
}

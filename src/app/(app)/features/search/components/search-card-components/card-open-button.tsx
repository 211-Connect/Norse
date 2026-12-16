'use client';

import { useTranslation } from 'react-i18next';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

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
  const appConfig = useAppConfig();
  const [isOpen, setOpenCardId] = useCardOpen(cardId);
  const text = isOpen
    ? t('call_to_action.see_less', { defaultValue: 'See less' })
    : appConfig.search.texts?.viewDetailsText ||
      t('call_to_action.view_details');

  return (
    <button
      type="button"
      data-card-toggle
      className={className}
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
      {text}
    </button>
  );
}

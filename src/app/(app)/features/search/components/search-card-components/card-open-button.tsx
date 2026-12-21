'use client';

import { useTranslation } from 'react-i18next';

import {
  detailsIdOf,
  useCardHasMore,
  useCardOpen,
} from '../../hooks/useCardOpen';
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
  const hasMore = useCardHasMore(cardId);
  const text = isOpen
    ? t('call_to_action.click_to_collapse', {
        defaultValue: 'Click to collapse',
      })
    : t('call_to_action.click_for_more', {
        defaultValue: 'Click to show more',
      });
  const touchText = isOpen
    ? t('call_to_action.tap_to_collapse', {
        defaultValue: 'Tap to collapse',
      })
    : t('call_to_action.tap_for_more', { defaultValue: 'Tap to show more' });

  if (!isOpen && !hasMore) return null;

  return (
    <button
      type="button"
      data-card-toggle
      className="text-primary bg-card min-h-6 self-start [@media(hover:hover)]:absolute [@media(hover:hover)]:right-0 [@media(hover:hover)]:bottom-full [@media(hover:hover)]:z-10 [@media(hover:hover)]:rounded-sm [@media(hover:hover)]:px-1 text-sm font-semibold underline-offset-2 opacity-0 group-hover:opacity-100 hover:underline focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
      aria-expanded={isOpen}
      aria-controls={isOpen ? detailsIdOf(cardId) : undefined}
      onClick={(event) => {
        const button = event.currentTarget;
        keepInPlace(
          button,
          () => button.getBoundingClientRect().top,
          () => setOpenCardId(isOpen ? null : cardId),
        );
      }}
    >
      <span className="[@media(hover:none)]:hidden">{text}</span>
      <span className="hidden [@media(hover:none)]:inline">{touchText}</span>
      <span className="sr-only">: {name}</span>
    </button>
  );
}

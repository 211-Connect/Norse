'use client';

import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { buttonVariants } from '@/app/(app)/shared/components/ui/button';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { cn } from '@/app/(app)/shared/lib/utils';
import type { ResultType } from '@/app/(app)/shared/store/results';

import { detailsIdOf, useCardOpen } from '../hooks/useCardOpen';
import { SearchCardComponentId } from '../types/card-component-ids';
import { scrolledAway } from '../utils/card-in-view';
import { keepInPlace } from '../utils/keep-in-place';
import {
  getSearchCardComponentById,
  shouldSearchCardComponentRender,
} from './card-component-registry';
import { DetailsLink } from './search-card-components/details-link';

const DETAIL_IDS = [
  SearchCardComponentId.DESCRIPTION,
  SearchCardComponentId.CATEGORIES,
  SearchCardComponentId.ELIGIBILITY,
  SearchCardComponentId.HOURS,
  SearchCardComponentId.APPLICATION_PROCESS,
];

function useCloseOnScrollAway(cardId: string) {
  const [isOpen, setOpenCardId] = useCardOpen(cardId);
  const details = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const card = document.getElementById(cardId);
    if (!isOpen || !card) return;
    let wasSeen = false;
    const check = () => {
      const rect = card.getBoundingClientRect();
      if (!rect.height) return;
      const top = parseFloat(getComputedStyle(card).scrollMarginTop) || 0;
      if (!scrolledAway(rect, { top, bottom: window.innerHeight })) {
        wasSeen = true;
        return;
      }
      if (!wasSeen) return;
      const hadFocus = details.current?.contains(document.activeElement);
      const isAbove = rect.top < top;
      keepInPlace(
        card,
        () => (isAbove ? card.getBoundingClientRect().bottom : 0),
        () => setOpenCardId(null),
      );
      if (hadFocus)
        card
          .querySelector<HTMLElement>('[data-card-toggle]')
          ?.focus({ preventScroll: true });
    };
    const options = { capture: true, passive: true };
    window.addEventListener('scroll', check, options);
    const firstCheck = requestAnimationFrame(check);
    return () => {
      cancelAnimationFrame(firstCheck);
      window.removeEventListener('scroll', check, options);
    };
  }, [isOpen, cardId]);

  return { isOpen, details };
}

export function CardDetails({
  result,
  shownIds,
}: {
  result: ResultType;
  shownIds: string[];
}) {
  const { t } = useTranslation('common');
  const appConfig = useAppConfig();
  const { isOpen, details } = useCloseOnScrollAway(result._id);

  if (!isOpen) return null;

  return (
    <div
      ref={details}
      id={detailsIdOf(result._id)}
      data-testid="card-details"
      className="flex flex-col gap-3 print:hidden"
    >
      {DETAIL_IDS.filter(
        (id) =>
          !shownIds.includes(id) &&
          shouldSearchCardComponentRender(id, result, appConfig),
      ).map((id) => {
        const Component = getSearchCardComponentById(id);
        return Component ? <Component key={id} result={result} /> : null;
      })}
      <DetailsLink
        result={result}
        text={t('call_to_action.open_full_page', {
          defaultValue: 'Open full page',
        })}
        className={cn(buttonVariants({ variant: 'link' }), 'self-start px-0')}
      />
    </div>
  );
}

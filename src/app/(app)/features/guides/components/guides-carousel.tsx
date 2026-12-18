'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { GuideSummary } from '@/app/(app)/features/guides/lib/types';
import { Button } from '@/app/(app)/shared/components/ui/button';

import { GuideCard } from './guide-card';

/**
 * Picture cards in a row that scrolls sideways: three at a time on wide
 * screens, two on tablets, one and a bit on phones (swipe). The arrows move
 * one page and are hidden when everything fits.
 */
export function GuidesCarousel({ guides }: { guides: GuideSummary[] }) {
  const { t } = useTranslation('guides');
  const track = useRef<HTMLUListElement>(null);
  const [canBack, setCanBack] = useState(false);
  const [canForward, setCanForward] = useState(false);

  const update = useCallback(() => {
    const element = track.current;
    if (!element) return;
    // Right-to-left pages scroll to negative offsets.
    const position = Math.abs(element.scrollLeft);
    setCanBack(position > 1);
    setCanForward(position + element.clientWidth < element.scrollWidth - 1);
  }, []);

  useEffect(() => {
    update();
    const element = track.current;
    if (!element) return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [update, guides.length]);

  const page = (direction: 1 | -1) => {
    const element = track.current;
    if (!element) return;
    const rtl = getComputedStyle(element).direction === 'rtl';
    element.scrollBy({
      left: direction * (rtl ? -1 : 1) * element.clientWidth,
      behavior: 'smooth',
    });
  };

  const arrows = canBack || canForward;

  return (
    <div className="relative">
      <ul
        ref={track}
        onScroll={update}
        className="-mx-1 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-1 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        data-testid="guides-carousel"
      >
        {guides.map((guide) => (
          <li
            key={guide.id}
            className="w-[85%] shrink-0 snap-start sm:w-[calc((100%-16px)/2)] lg:w-[calc((100%-32px)/3)]"
          >
            <GuideCard guide={guide} variant="picture" />
          </li>
        ))}
      </ul>
      {arrows && (
        <div className="mt-3 hidden justify-end gap-2 sm:flex">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => page(-1)}
            disabled={!canBack}
            aria-label={t('previous')}
          >
            <ChevronLeft className="size-5 rtl:rotate-180" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => page(1)}
            disabled={!canForward}
            aria-label={t('next')}
          >
            <ChevronRight
              className="size-5 rtl:rotate-180"
              aria-hidden="true"
            />
          </Button>
        </div>
      )}
    </div>
  );
}

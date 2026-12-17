'use client';

import { ChevronRight, FileDown } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { readyMadeFor } from '@/app/(app)/features/guides/lib/ready-made';
import type { ReadyMadeArea } from '@/app/(app)/features/guides/lib/types';
import { stateName } from '@/app/(app)/features/landing-pages/lib/slugs';
import { Link } from '@/app/(app)/shared/components/link';
import { Input } from '@/app/(app)/shared/components/ui/input';
import { Label } from '@/app/(app)/shared/components/ui/label';
import { cn } from '@/app/(app)/shared/lib/utils';

import { useGuides } from './guides-provider';

/** The anchor "Browse guides by area" links to. */
export const READY_MADE_ANCHOR = 'ready-made';

const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** A guide's share link; a click makes and downloads it at once. */
export function ReadyMadeGuideLink({
  guideId,
  areaId,
  className,
}: {
  guideId: number;
  areaId: string;
  className?: string;
}) {
  const { data, openGuide } = useGuides();
  const guide = data.guides.find(({ id }) => id === guideId);
  if (!guide) return null;
  const params = new URLSearchParams({
    guide: String(guideId),
    area: areaId,
  });
  return (
    <Link
      href={`/guides?${params}`}
      className={cn('text-primary font-semibold underline', className)}
      scroll={false}
      data-testid="ready-made-guide"
      data-guide={guideId}
      onClick={(event: React.MouseEvent) => {
        event.preventDefault();
        openGuide(guideId, areaId, { start: true });
      }}
    >
      {guide.name}
    </Link>
  );
}

/**
 * Within a state: each county followed by its cities, then cities whose
 * county has no ready-made guides.
 */
function inCountyOrder(areas: ReadyMadeArea[]): ReadyMadeArea[] {
  const counties = areas.filter(({ area }) => area.type === 'county');
  const countyIds = new Set(counties.map(({ area }) => area.id));
  const cities = areas.filter(({ area }) => area.type === 'place');
  return [
    ...counties.flatMap((county) => [
      county,
      ...cities.filter(({ area }) => area.countyId === county.area.id),
    ]),
    ...cities.filter(
      ({ area }) => !area.countyId || !countyIds.has(area.countyId),
    ),
  ];
}

/**
 * The Guides page's ready-made guides (docs/guides.md, "Ready-made
 * guides"): the areas with ready-made guides by state, county and city, a
 * filter, the visitor's area open first. Hidden when there are none.
 */
export function ReadyMadeGuides() {
  const { t } = useTranslation('guides');
  const { data, readyMade, visitorAreaId } = useGuides();
  const filterId = useId();
  const [query, setQuery] = useState('');

  const mine = readyMadeFor(readyMade, data.areas, visitorAreaId);
  const states = useMemo(() => {
    const byState = new Map<string, ReadyMadeArea[]>();
    for (const entry of readyMade) {
      const list = byState.get(entry.area.state) ?? [];
      list.push(entry);
      byState.set(entry.area.state, list);
    }
    return [...byState].map(([state, areas]) => ({
      state,
      areas: inCountyOrder(areas),
    }));
  }, [readyMade]);

  if (readyMade.length === 0) return null;

  const needle = fold(query);
  const shown = states
    .map(({ state, areas }) => ({
      state,
      areas: needle
        ? areas.filter(({ area }) => fold(area.name).includes(needle))
        : areas,
    }))
    .filter(({ areas }) => areas.length > 0);
  const manyStates = states.length > 1;

  return (
    <section
      id={READY_MADE_ANCHOR}
      aria-labelledby={`${filterId}-heading`}
      className="mx-auto flex w-full max-w-3xl scroll-mt-24 flex-col gap-4"
      data-testid="ready-made-guides"
    >
      <div className="text-center">
        <h2
          id={`${filterId}-heading`}
          className="text-2xl font-bold tracking-tight"
        >
          {t('ready_made.heading')}
        </h2>
        <p className="text-muted-foreground mt-1">{t('ready_made.intro')}</p>
      </div>

      {readyMade.length > 6 && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={filterId}>{t('ready_made.filter')}</Label>
          <Input
            id={filterId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('ready_made.filter_placeholder')}
            autoComplete="off"
            data-testid="ready-made-filter"
          />
        </div>
      )}

      {shown.length === 0 ? (
        <p className="text-muted-foreground text-center" role="status">
          {t('ready_made.no_match', { query })}
        </p>
      ) : (
        shown.map(({ state, areas }) => (
          <div key={state} className="flex flex-col gap-2">
            {manyStates && (
              <h3 className="text-lg font-semibold">{stateName(state)}</h3>
            )}
            <ul className="flex flex-col gap-2">
              {areas.map(({ area, guideIds }) => (
                <li
                  key={area.id}
                  className={cn(
                    area.type === 'place' &&
                      !needle &&
                      areas.some(
                        ({ area: other }) => other.id === area.countyId,
                      )
                      ? 'ms-6'
                      : undefined,
                  )}
                >
                  <details
                    className="group bg-card rounded-md border"
                    open={area.id === mine?.area.id || undefined}
                    data-testid="ready-made-area"
                    data-area={area.id}
                  >
                    <summary className="flex cursor-pointer list-none items-center gap-2 p-3 [&::-webkit-details-marker]:hidden">
                      <ChevronRight
                        className="size-4 shrink-0 transition-transform group-open:rotate-90 rtl:rotate-180 rtl:group-open:rotate-90"
                        aria-hidden="true"
                      />
                      <span className="font-semibold">{area.name}</span>
                      {area.id === mine?.area.id && (
                        <span className="bg-primary/10 text-primary rounded-sm px-1.5 py-0.5 text-xs font-semibold">
                          {t('ready_made.your_area')}
                        </span>
                      )}
                      <span className="text-muted-foreground ms-auto text-sm">
                        {t('ready_made.guides_count', {
                          count: guideIds.length,
                        })}
                      </span>
                    </summary>
                    <ul className="flex flex-col gap-2 border-t p-3 ps-9">
                      {guideIds.map((guideId) => (
                        <li key={guideId} className="flex items-center gap-2">
                          <FileDown
                            className="text-primary size-4 shrink-0"
                            aria-hidden="true"
                          />
                          <ReadyMadeGuideLink
                            guideId={guideId}
                            areaId={area.id}
                          />
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

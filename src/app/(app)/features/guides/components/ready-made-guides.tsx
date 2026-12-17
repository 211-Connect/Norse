'use client';

import { FileDown } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  areaSlugs,
  guidePagePath,
  guideSlug,
} from '@/app/(app)/features/guides/lib/guide-pages';
import { readyMadeFor } from '@/app/(app)/features/guides/lib/ready-made';
import type { ReadyMadeArea } from '@/app/(app)/features/guides/lib/types';
import { stateName } from '@/app/(app)/features/landing-pages/lib/slugs';
import { Link } from '@/app/(app)/shared/components/link';
import { Input } from '@/app/(app)/shared/components/ui/input';
import { Label } from '@/app/(app)/shared/components/ui/label';
import { cn } from '@/app/(app)/shared/lib/utils';

import { foldText } from './area-picker';
import { useGuides } from './guides-provider';

/** The anchor "Browse guides by area" links to. */
export const READY_MADE_ANCHOR = 'ready-made';

/** A ready-made guide as a pill with a download icon. */
const CHIP =
  'border-primary/30 bg-background hover:bg-primary/5 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm no-underline transition-colors';

/**
 * A ready-made guide: links to its page (docs/guides.md, "Guide pages"),
 * so search engines and new tabs reach it, while a click makes and
 * downloads the PDF at once. `chip`: a pill with a download icon, for
 * lists; else an inline text link.
 */
export function ReadyMadeGuideLink({
  guideId,
  areaId,
  chip = false,
  className,
}: {
  guideId: number;
  areaId: string;
  chip?: boolean;
  className?: string;
}) {
  const { data, openGuide } = useGuides();
  const slugs = useMemo(() => areaSlugs(data.areas), [data.areas]);
  const guide = data.guides.find(({ id }) => id === guideId);
  const areaSlug = slugs.get(areaId);
  if (!guide || !areaSlug) return null;
  return (
    <Link
      href={`/${guidePagePath(guideSlug(guide.id, guide.name), areaSlug)}`}
      className={cn(
        'text-primary font-semibold underline',
        chip && CHIP,
        className,
      )}
      scroll={false}
      data-testid="ready-made-guide"
      data-guide={guideId}
      onClick={(event: React.MouseEvent) => {
        event.preventDefault();
        openGuide(guideId, areaId, { start: true });
      }}
    >
      {chip && <FileDown className="size-4 shrink-0" aria-hidden="true" />}
      {guide.name}
    </Link>
  );
}

/**
 * The visitor's area's ready-made guides, for the top of the Guides page.
 * Nothing when their saved location has none.
 */
export function ReadyMadeForVisitor() {
  const { t } = useTranslation('guides');
  const { data, readyMade, visitorAreaId } = useGuides();
  const mine = readyMadeFor(readyMade, data.areas, visitorAreaId);
  if (!mine) return null;
  return (
    <section
      className="border-primary/30 bg-primary/5 mx-auto flex w-full max-w-3xl flex-col gap-3 rounded-lg border p-4 sm:p-5"
      aria-labelledby="ready-made-visitor-heading"
      data-testid="ready-made-visitor"
      data-area={mine.area.id}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="ready-made-visitor-heading" className="text-lg font-semibold">
          {t('ready_made.visitor_heading', { area: mine.area.name })}
        </h2>
        <a
          href={`#${READY_MADE_ANCHOR}`}
          className="text-primary text-sm underline"
        >
          {t('ready_made.other_areas')}
        </a>
      </div>
      <ul className="flex flex-wrap gap-2">
        {mine.guideIds.map((guideId) => (
          <li key={guideId}>
            <ReadyMadeGuideLink guideId={guideId} areaId={mine.area.id} chip />
          </li>
        ))}
      </ul>
    </section>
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
 * guides"): each area with ready-made guides, by state, county and city,
 * with its guides as one-click links; a filter from seven areas; the
 * visitor's area marked. Hidden when there are none.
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

  const needle = foldText(query);
  const shown = states
    .map(({ state, areas }) => ({
      state,
      areas: needle
        ? areas.filter(({ area }) => foldText(area.name).includes(needle))
        : areas,
    }))
    .filter(({ areas }) => areas.length > 0);
  const manyStates = states.length > 1;
  // Area names sit under the state's heading when there is more than one.
  const AreaHeading = manyStates ? 'h4' : 'h3';

  return (
    <section
      id={READY_MADE_ANCHOR}
      aria-labelledby={`${filterId}-heading`}
      className="mx-auto flex w-full max-w-4xl scroll-mt-24 flex-col gap-4"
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
                  <div
                    className={cn(
                      'bg-card flex flex-col gap-x-6 gap-y-2 rounded-md border p-3 sm:flex-row sm:items-center',
                      area.id === mine?.area.id &&
                        'border-primary ring-primary/20 ring-2',
                    )}
                    data-testid="ready-made-area"
                    data-area={area.id}
                    data-yours={area.id === mine?.area.id || undefined}
                  >
                    <AreaHeading className="flex shrink-0 flex-wrap items-center gap-2 font-semibold sm:w-52">
                      {area.name}
                      {area.id === mine?.area.id && (
                        <span className="bg-primary/10 text-primary rounded-sm px-1.5 py-0.5 text-xs font-semibold">
                          {t('ready_made.your_area')}
                        </span>
                      )}
                    </AreaHeading>
                    <ul
                      className="flex flex-wrap gap-2"
                      aria-label={t('ready_made.guides_for', {
                        area: area.name,
                      })}
                    >
                      {guideIds.map((guideId) => (
                        <li key={guideId}>
                          <ReadyMadeGuideLink
                            guideId={guideId}
                            areaId={area.id}
                            chip
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

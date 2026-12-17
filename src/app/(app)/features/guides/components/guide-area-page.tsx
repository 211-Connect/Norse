import type { TFunction } from 'i18next';
import { ArrowRight, ChevronRight, Globe, MapPin, Phone } from 'lucide-react';

import type {
  GuideArea,
  GuidePageContent,
  GuideSummary,
} from '@/app/(app)/features/guides/lib/types';
import { Link } from '@/app/(app)/shared/components/link';
import { buttonVariants } from '@/app/(app)/shared/components/ui/button';
import { cn } from '@/app/(app)/shared/lib/utils';

import { GuidePageActions } from './guide-page-actions';

type GuideAreaPageProps = {
  t: TFunction;
  guide: GuideSummary;
  area: GuideArea;
  content: GuidePageContent;
  /** Section id → its search on this area, for one-search sections. */
  searchHrefs: Record<string, string>;
  /** The made guide's date, in the page's language. */
  updated: string;
  otherGuides: { guide: GuideSummary; path: string }[];
  otherAreas: { area: GuideArea; path: string }[];
};

/**
 * The place cards' icons, drawn once per page and referenced by each card
 * (`PlaceIcon`), so a guide with 60 places doesn't repeat 180 inline SVGs
 * in both the HTML and the React payload.
 */
const PLACE_ICONS = { pin: MapPin, phone: Phone, web: Globe } as const;

function PlaceIconSymbols() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true">
      {Object.entries(PLACE_ICONS).map(([name, Icon]) => (
        <symbol key={name} id={`guide-icon-${name}`} viewBox="0 0 24 24">
          <Icon />
        </symbol>
      ))}
    </svg>
  );
}

function PlaceIcon({
  name,
  className,
}: {
  name: keyof typeof PLACE_ICONS;
  className: string;
}) {
  return (
    <svg className={className} aria-hidden="true">
      <use href={`#guide-icon-${name}`} />
    </svg>
  );
}

/** `tel:` digits of a displayed phone number, extension dropped. */
const telHref = (phone: string) =>
  `tel:${phone.split(/ext/i)[0].replace(/[^\d+]/g, '')}`;

/**
 * A ready-made guide as a web page (docs/guides.md, "Guide pages"): the
 * guide's sections and places for one area as plain HTML, each place
 * linking to its resource page, with Download and Customize for the PDF,
 * and links to the area's other guides and the guide's other areas.
 * Rendered on the server; only the buttons run in the browser.
 */
export function GuideAreaPage({
  t,
  guide,
  area,
  content,
  searchHrefs,
  updated,
  otherGuides,
  otherAreas,
}: GuideAreaPageProps) {
  const { sections } = content;

  return (
    <div className="container mx-auto flex max-w-4xl flex-col gap-8 px-4 py-8 sm:py-12">
      <PlaceIconSymbols />
      <nav aria-label={t('page.breadcrumb')}>
        <ol className="text-muted-foreground flex flex-wrap items-center gap-1 text-sm">
          <li>
            <Link href="/guides" className="hover:text-foreground underline">
              {t('heading')}
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="size-3.5" />
          </li>
          <li aria-current="page">{guide.name}</li>
        </ol>
      </nav>

      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-bold tracking-tight">
          {t('page.title', { guide: guide.name, area: area.name })}
        </h1>
        {guide.description && (
          <p className="text-muted-foreground text-lg">{guide.description}</p>
        )}
        <p className="text-muted-foreground text-sm">
          {t('page.updated', { date: updated })} · {t('pdf.note')}
        </p>
        <GuidePageActions guideId={guide.id} areaId={area.id} />
      </header>

      {sections.length > 1 && (
        <nav
          aria-label={t('pdf.contents')}
          className="rounded-md border bg-white p-4"
        >
          <h2 className="mb-2 font-semibold">{t('pdf.contents')}</h2>
          <ul className="flex flex-col gap-1">
            {sections.map((section) => (
              <li key={section.id} className="flex justify-between gap-4">
                <a
                  href={`#section-${section.id}`}
                  className="text-primary underline"
                >
                  {section.heading}
                </a>
                <span className="text-muted-foreground shrink-0 text-sm whitespace-nowrap">
                  {t('pdf.places', { count: section.places.length })}
                </span>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {sections.map((section) => (
        <section
          key={section.id}
          id={`section-${section.id}`}
          aria-labelledby={`section-${section.id}-heading`}
          className="flex scroll-mt-24 flex-col gap-3"
          data-testid="guide-page-section"
        >
          <div>
            <h2
              id={`section-${section.id}-heading`}
              className="text-2xl font-semibold"
            >
              {section.heading}
            </h2>
            {section.description && (
              <p className="text-muted-foreground mt-1">
                {section.description}
              </p>
            )}
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {section.places.map((item) => {
              return (
                <li
                  key={item.id}
                  className="flex min-w-0 flex-col gap-1.5 rounded-md border bg-white p-4"
                  data-testid="guide-page-place"
                >
                  <h3 className="font-semibold">
                    <Link
                      href={`/search/${encodeURIComponent(item.id)}`}
                      className="text-primary underline"
                    >
                      {item.name}
                    </Link>
                  </h3>
                  {item.address && (
                    <p className="text-muted-foreground flex items-start gap-1.5 text-sm">
                      <PlaceIcon
                        name="pin"
                        className="mt-0.5 size-4 shrink-0"
                      />
                      {item.address}
                    </p>
                  )}
                  {item.phone && (
                    <p className="flex items-center gap-1.5 text-sm">
                      <PlaceIcon name="phone" className="size-4 shrink-0" />
                      <a href={telHref(item.phone)} className="underline">
                        {item.phone}
                      </a>
                    </p>
                  )}
                  {item.website && (
                    <p className="flex min-w-0 items-center gap-1.5 text-sm">
                      <PlaceIcon name="web" className="size-4 shrink-0" />
                      <a
                        href={item.website}
                        className="min-w-0 truncate underline"
                        rel="nofollow noopener"
                        target="_blank"
                      >
                        {item.website.replace(/^https?:\/\/(www\.)?/, '')}
                      </a>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          {searchHrefs[section.id] && (
            <Link
              href={searchHrefs[section.id]}
              className={cn(
                buttonVariants({ variant: 'outline' }),
                'self-start',
              )}
              aria-label={t('page.see_more_label', {
                section: section.heading,
                area: area.name,
              })}
              data-testid="guide-page-see-more"
            >
              {t('page.see_more')}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          )}
        </section>
      ))}

      {(otherGuides.length > 0 || otherAreas.length > 0) && (
        <footer className="grid gap-6 border-t pt-6 sm:grid-cols-2">
          {otherGuides.length > 0 && (
            <nav aria-labelledby="guide-page-other-guides">
              <h2 id="guide-page-other-guides" className="mb-2 font-semibold">
                {t('page.other_guides', { area: area.name })}
              </h2>
              <ul className="flex flex-col gap-1">
                {otherGuides.map(({ guide: other, path }) => (
                  <li key={other.id}>
                    <Link href={`/${path}`} className="text-primary underline">
                      {other.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          {otherAreas.length > 0 && (
            <nav aria-labelledby="guide-page-other-areas">
              <h2 id="guide-page-other-areas" className="mb-2 font-semibold">
                {t('page.other_areas', { guide: guide.name })}
              </h2>
              <ul className="flex flex-wrap gap-x-4 gap-y-1">
                {otherAreas.map(({ area: other, path }) => (
                  <li key={other.id}>
                    <Link href={`/${path}`} className="text-primary underline">
                      {other.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </footer>
      )}
    </div>
  );
}

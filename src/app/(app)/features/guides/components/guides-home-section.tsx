'use client';

import { useTranslation } from 'react-i18next';

import { Link } from '@/app/(app)/shared/components/link';
import { Separator } from '@/app/(app)/shared/components/ui/separator';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { cn } from '@/app/(app)/shared/lib/utils';

import { GuideCard } from './guide-card';
import { GuidesCarousel } from './guides-carousel';
import { useGuides } from './guides-provider';

/**
 * The home page's guides (docs/guides.md, "Home page"): the guides ticked
 * "Show on home page", else the first ones, up to the limit; as a carousel
 * or a grid; "See all guides" when there are more.
 */
export function GuidesHomeSection({ className }: { className?: string }) {
  const { t } = useTranslation('guides');
  const { guides: settings } = useAppConfig();
  const { data } = useGuides();

  const ticked = data.guides.filter((guide) => guide.showOnHome);
  const shown = (ticked.length > 0 ? ticked : data.guides).slice(
    0,
    settings.homeLimit,
  );
  if (shown.length === 0) return null;
  const more = data.guides.length > shown.length;

  return (
    <section
      className={cn('container mx-auto', className)}
      aria-labelledby="home-guides-heading"
      data-testid="home-guides"
    >
      <div className="mb-4 sm:mb-8">
        <h2
          id="home-guides-heading"
          className="text-center text-3xl font-bold tracking-tight"
        >
          {settings.texts.heading || t('home_heading')}
        </h2>
        <Separator className="bg-primary mx-auto my-3 h-1 w-12 rounded-sm" />
        {settings.texts.intro && (
          <p className="text-muted-foreground mx-auto max-w-2xl text-center">
            {settings.texts.intro}
          </p>
        )}
      </div>

      {settings.homeLayout === 'grid' ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((guide) => (
            <li key={guide.id}>
              <GuideCard guide={guide} variant="compact" />
            </li>
          ))}
        </ul>
      ) : (
        <GuidesCarousel guides={shown} />
      )}

      {more && (
        <p className="mt-4 text-center">
          <Link href="/guides" className="text-primary font-semibold underline">
            {t('see_all')}
          </Link>
        </p>
      )}
    </section>
  );
}

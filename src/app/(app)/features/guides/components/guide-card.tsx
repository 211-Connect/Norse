'use client';

import { BookOpen, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GuideSummary } from '@/app/(app)/features/guides/lib/types';
import { Image } from '@/app/(app)/shared/components/image';
import { cn } from '@/app/(app)/shared/lib/utils';

import { useGuides } from './guides-provider';

/**
 * A guide as a button that opens its dialog. `picture`: image on top, for
 * the carousel and the Guides page; `compact`: icon and text, for the grid.
 */
export function GuideCard({
  guide,
  variant,
  className,
}: {
  guide: GuideSummary;
  variant: 'picture' | 'compact';
  className?: string;
}) {
  const { t } = useTranslation('guides');
  const { openGuide } = useGuides();
  const sections = t('sections_count', { count: guide.sections.length });

  if (variant === 'compact') {
    return (
      <button
        type="button"
        onClick={() => openGuide(guide.id)}
        className={cn(
          'hover:border-primary focus-visible:ring-ring flex w-full cursor-pointer items-start gap-3 rounded-md border bg-white p-4 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none',
          className,
        )}
        data-testid="guide-card"
        data-guide={guide.id}
      >
        {guide.image?.icon ? (
          <Image
            src={guide.image.url}
            alt=""
            width={32}
            height={32}
            className="size-8 shrink-0 object-contain"
          />
        ) : (
          <BookOpen
            className="text-primary mt-0.5 size-6 shrink-0"
            aria-hidden="true"
          />
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="font-semibold">{guide.name}</span>
          {guide.description && (
            <span className="text-muted-foreground line-clamp-2 text-sm">
              {guide.description}
            </span>
          )}
          <span className="text-muted-foreground text-xs">{sections}</span>
        </span>
        <ChevronRight
          className="text-muted-foreground mt-0.5 size-5 shrink-0"
          aria-hidden="true"
        />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => openGuide(guide.id)}
      className={cn(
        'group hover:border-primary focus-visible:ring-ring flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-md border bg-white text-left transition-colors focus-visible:ring-2 focus-visible:outline-none',
        className,
      )}
      data-testid="guide-card"
      data-guide={guide.id}
    >
      <span
        className={cn(
          'bg-primary/10 flex w-full items-center justify-center overflow-hidden',
          // Icons sit on a short band; photos and the fallback fill 16:9.
          guide.image?.icon ? 'h-28' : 'aspect-[16/9]',
        )}
      >
        {guide.image?.icon ? (
          <Image
            src={guide.image.url}
            alt=""
            width={64}
            height={64}
            className="size-16 object-contain transition-transform group-hover:scale-105"
          />
        ) : guide.image ? (
          <Image
            src={guide.image.url}
            alt=""
            width={640}
            height={360}
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="size-full object-cover transition-transform group-hover:scale-[1.02]"
          />
        ) : (
          <BookOpen className="text-primary size-12" aria-hidden="true" />
        )}
      </span>
      <span className="flex flex-1 flex-col gap-2 p-4">
        <span className="text-lg font-semibold">{guide.name}</span>
        {guide.description && (
          <span className="text-muted-foreground line-clamp-3 text-sm">
            {guide.description}
          </span>
        )}
        <span className="mt-auto flex items-center justify-between pt-2 text-sm">
          <span className="text-muted-foreground">{sections}</span>
          <span className="text-primary font-semibold group-hover:underline">
            {t('get_guide')}
          </span>
        </span>
      </span>
    </button>
  );
}

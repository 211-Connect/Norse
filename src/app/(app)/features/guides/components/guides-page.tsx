'use client';

import { useTranslation } from 'react-i18next';

import type { GuidesData } from '@/app/(app)/features/guides/lib/types';
import { Link } from '@/app/(app)/shared/components/link';
import { Separator } from '@/app/(app)/shared/components/ui/separator';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { GuideCard } from './guide-card';
import { ReadyMadeForVisitor, ReadyMadeGuides } from './ready-made-guides';

/**
 * The Guides page: heading, intro, the visitor's ready-made guides, every
 * guide as a picture card, then ready-made guides by area.
 */
export function GuidesPage({ data }: { data: GuidesData }) {
  const { t } = useTranslation('guides');
  const { guides: settings } = useAppConfig();

  return (
    <div className="container mx-auto flex flex-col gap-8 px-4 py-8 sm:py-12">
      <header className="mx-auto flex max-w-2xl flex-col items-center text-center">
        <h1 className="text-3xl font-bold tracking-tight">
          {settings.texts.heading || t('heading')}
        </h1>
        <Separator className="bg-primary mx-auto my-3 h-1 w-12 rounded-sm" />
        <p className="text-muted-foreground">
          {settings.texts.intro || t('intro')}
        </p>
      </header>

      <ReadyMadeForVisitor />

      {data.guides.length === 0 ? (
        <p className="text-muted-foreground text-center">{t('none')}</p>
      ) : (
        <ul className="mx-auto grid w-full max-w-6xl gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.guides.map((guide) => (
            <li key={guide.id}>
              <GuideCard guide={guide} variant="picture" />
            </li>
          ))}
        </ul>
      )}

      <ReadyMadeGuides />

      {settings.showOrganizationLink && (
        <p className="text-center text-sm">
          <Link href="/directories" className="text-primary underline">
            {settings.texts.organizationLink || t('organization_link')}
          </Link>
        </p>
      )}
    </div>
  );
}

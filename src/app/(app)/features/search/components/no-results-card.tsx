'use client';

import { Phone } from 'lucide-react';
import Image from 'next/image';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { buttonVariants } from '@/app/(app)/shared/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/app/(app)/shared/components/ui/card';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { cn } from '@/app/(app)/shared/lib/utils';
import { getImageUrl } from '@/app/(app)/shared/utils/getImageUrl';

import { useEffectiveSearchParams } from '../context/fixed-search-context';
import { v2QueryText } from '../utils/v2-query-text';
import { NoResultsCall } from './no-results-call';

export function NoResultsCard({
  text: textOverride,
  prompt,
  listIncomplete,
}: { text?: string; prompt?: ReactNode; listIncomplete?: boolean } = {}) {
  const { t } = useTranslation('page-search');
  const appConfig = useAppConfig();
  const searchParams = useEffectiveSearchParams();

  const text =
    textOverride ||
    appConfig.search.texts?.noResultsFallbackText ||
    (appConfig?.contact?.number
      ? t('no_results.need_help')
      : t('no_results.alt_subtitle'));

  const call = appConfig?.contact?.number && (
    <NoResultsCall
      number={appConfig.contact.number}
      v2={appConfig.featureFlags?.enableV2Api === true}
      className={cn(buttonVariants({ size: 'sm' }), 'gap-1')}
    >
      <Phone className="size-4" /> {appConfig.contact.number}
    </NoResultsCall>
  );

  if (listIncomplete) return <div className="flex justify-center">{call}</div>;

  return (
    <Card data-testid="no-results-card">
      {prompt}
      <CardHeader className="text-center">
        <CardTitle>
          {appConfig.search.texts?.noResultsTitle || t('no_results.title')}
        </CardTitle>
        <CardDescription>
          {appConfig.featureFlags?.enableV2Api === true && searchParams
            ? v2QueryText(searchParams)
            : searchParams?.get('query_label') || searchParams?.get('query')}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex items-center justify-center p-2">
        <Image
          src={getImageUrl('undraw_searching.svg')}
          width={0}
          height={150}
          alt={t(
            'no_results.illustration',
            'Illustration of a person searching',
          )}
          style={{ height: '150px', width: 'auto' }}
        />
      </CardContent>

      <CardFooter className="flex flex-col items-center justify-center gap-2 text-center">
        <p className="font-semibold">{text}</p>

        {call}
      </CardFooter>
    </Card>
  );
}

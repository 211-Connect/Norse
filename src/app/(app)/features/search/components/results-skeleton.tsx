'use client';

import { useTranslation } from 'react-i18next';
import { Card, CardContent } from '@/app/(app)/shared/components/ui/card';
import { Skeleton } from '@/app/(app)/shared/components/ui/skeleton';

export function ResultsSkeleton() {
  const { t } = useTranslation('common');
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex flex-col gap-3"
      data-testid="v2-results-loading"
    >
      <span className="sr-only">
        {t('ui.loading_results', 'Loading results…')}
      </span>
      {[0, 1, 2].map((card) => (
        <Card key={card} aria-hidden="true" className="sm:p-4">
          <CardContent className="flex flex-col gap-3">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-9 w-full" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

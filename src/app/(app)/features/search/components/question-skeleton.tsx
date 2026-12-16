import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Skeleton } from '@/app/(app)/shared/components/ui/skeleton';

export function QuestionSkeleton({
  improving = false,
  height,
}: {
  improving?: boolean;
  height?: number;
}) {
  const { t } = useTranslation('common');
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={improving ? undefined : 'Loading questions'}
      className="mt-3 flex flex-col gap-2 rounded-lg border border-primary/25 bg-[color-mix(in_srgb,var(--color-primary)_6%,white)] p-3 max-md:py-2.5 md:gap-3 md:p-4 lg:mt-0 print:hidden"
      style={improving && height ? { minHeight: height } : undefined}
      data-testid={improving ? 'question-improving' : 'question-skeleton'}
    >
      {improving ? (
        <p className="flex items-center gap-2 text-lg font-semibold">
          <Loader2
            aria-hidden="true"
            className="size-5 shrink-0 motion-safe:animate-spin"
          />
          {t('v2_improving_results', 'Improving your results')}
        </p>
      ) : (
        <Skeleton className="h-6 w-3/4" />
      )}
      {[0, 1, 2].map((row) => (
        <Skeleton
          key={row}
          className={
            improving
              ? 'h-13 w-full rounded-lg bg-gray-100'
              : 'h-13 w-full rounded-lg bg-gray-100 max-md:hidden'
          }
        />
      ))}
    </div>
  );
}

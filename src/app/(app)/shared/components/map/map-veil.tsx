'use client';

import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/app/(app)/shared/lib/utils';

export function MapVeil({
  shown = true,
  loadingArea = false,
}: {
  shown?: boolean;
  loadingArea?: boolean;
}) {
  const { t } = useTranslation('common');

  return (
    <div
      data-testid="map-area-loading"
      data-shown={shown}
      aria-hidden={!shown}
      className={cn(
        'pointer-events-none absolute inset-0 flex items-center justify-center rounded-[inherit] bg-black/45 transition-opacity duration-200 print:hidden',
        shown ? 'opacity-100 delay-150' : 'opacity-0',
      )}
    >
      <span
        role="status"
        className="flex flex-col items-center gap-3 text-lg font-medium text-white drop-shadow"
      >
        <Loader2 aria-hidden className="size-10 animate-spin" />
        {shown &&
          (loadingArea
            ? t('map.loading_area', { defaultValue: 'Loading area…' })
            : t('map.loading_results', { defaultValue: 'Updating map…' }))}
      </span>
    </div>
  );
}

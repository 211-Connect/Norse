'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTopLoader } from 'nextjs-toploader';

import { DistanceSelect } from '@/app/(app)/shared/components/search/distance-select';

import { useShowsRadiusBesideSort } from '../hooks/use-shows-radius-beside-sort';
import { radiusHref } from '../utils/radius';

export function RadiusSelect() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { start } = useTopLoader();
  const shown = useShowsRadiusBesideSort();

  if (!shown) return null;
  return (
    <div data-testid="radius-select">
      <DistanceSelect
        onValueChange={(value) => {
          start();
          router.push(radiusHref(pathname, searchParams, value));
        }}
      />
    </div>
  );
}

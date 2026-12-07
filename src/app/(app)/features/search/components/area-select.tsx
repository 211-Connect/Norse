'use client';

import { useSetAtom } from 'jotai';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTopLoader } from 'nextjs-toploader';
import { useTranslation } from 'react-i18next';

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/app/(app)/shared/components/ui/select';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { persistSearchDistancePreference } from '@/app/(app)/shared/lib/search-distance-preference';
import { searchAtom } from '@/app/(app)/shared/store/search';

import { useRegionArea } from '../hooks/useRegionArea';
import { useV2Search } from '../v2/use-v2-search';
import { areaChanges, areaControl, areaHref } from '../utils/radius';

export function AreaSelect() {
  const { t, i18n } = useTranslation('page-search');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { start } = useTopLoader();
  const setSearch = useSetAtom(searchAtom);
  const { search } = useAppConfig();
  const { data } = useV2Search();
  const control = params
    ? areaControl({
        params,
        locationUsed: data?.location_used,
        radiusOptions: search.radiusOptions,
      })
    : null;
  const regionArea = useRegionArea(
    control?.fromWords ? null : control?.region,
    i18n.language,
  );

  if (!control) return null;
  const place = regionArea?.name ?? control.place ?? '';
  const text = (key: string, defaultValue: string, miles?: string) =>
    t(key, {
      place,
      miles,
      interpolation: { escapeValue: false },
      defaultValue,
    });
  const option = (value: string) => {
    if (value === 'in') return text('area_in', 'In {{place}}');
    if (value === '0') return text('area_any', 'Any distance');
    return text('area_within', 'Within {{miles}} miles', value);
  };
  const shown =
    control.region && control.value !== 'in'
      ? text(
          'area_within_place',
          'Within {{miles}} miles of {{place}}',
          control.value,
        )
      : option(control.value);

  if (control.options.length === 1) {
    return (
      <p className="text-sm font-medium" data-testid="area-fixed">
        {shown}
      </p>
    );
  }

  const choose = (value: string) => {
    if (!control.region) {
      persistSearchDistancePreference(value);
      setSearch((prev) => ({ ...prev, searchDistance: value }));
    }
    start();
    router.push(areaHref(pathname, params, areaChanges(control, value)));
  };

  return (
    <div className="max-w-80 min-w-0" data-testid="area-select">
      <Select value={control.value} onValueChange={choose}>
        <SelectTrigger
          aria-label={text('area_label', 'Search area')}
          className="h-9 w-auto max-w-full gap-2 [&>span]:truncate"
        >
          <SelectValue>{shown}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {control.options.map((value) => (
              <SelectItem key={value} value={value}>
                {option(value)}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}

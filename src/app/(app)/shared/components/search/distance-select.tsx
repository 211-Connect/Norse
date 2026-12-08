'use client';

import { useAtomValue, useSetAtom } from 'jotai';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { MAX_AREA_DISTANCE_MI } from '@/types/areaSearch';

import { useAppConfig } from '../../hooks/use-app-config';
import {
  DISTANCE_SELECT_CONTENT_ID,
  DISTANCE_SELECT_TRIGGER_ID,
} from '../../lib/aria-constants';
import { persistSearchDistancePreference } from '../../lib/search-distance-preference';
import { cn } from '../../lib/utils';
import {
  searchAtom,
  searchCoordinatesAtom,
  searchRegionAtom,
  searchDistanceAtom,
} from '../../store/search';
import { Label } from '../ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';

export interface DistanceSelectProps {
  className?: string;
  disabled?: boolean;
  onValueChange?: (value: string) => void;
}

export function DistanceSelect({
  className = '',
  disabled = false,
  onValueChange,
}: DistanceSelectProps) {
  const { t } = useTranslation('common');

  const appConfig = useAppConfig();
  const setSearch = useSetAtom(searchAtom);
  const coords = useAtomValue(searchCoordinatesAtom);
  const distance = useAtomValue(searchDistanceAtom);
  const region = useAtomValue(searchRegionAtom);
  const radiusOptions = useMemo(() => {
    const configuredRadiusOptions =
      appConfig?.search?.radiusOptions
        ?.map((option) => option.value)
        .filter((value): value is number => typeof value === 'number') ?? [];

    const baseOptions =
      configuredRadiusOptions.length > 0
        ? configuredRadiusOptions
        : [15, 30, 45];

    // Past an area's outline the API reaches at most MAX_AREA_DISTANCE_MI.
    const maxDistance = region ? MAX_AREA_DISTANCE_MI : 999;
    const options = baseOptions.filter((value) => value <= maxDistance);
    const numericDistance = Number(distance);
    const shouldAddCurrentDistance =
      Number.isFinite(numericDistance) &&
      numericDistance > 0 &&
      numericDistance <= maxDistance &&
      !options.includes(numericDistance);

    return shouldAddCurrentDistance
      ? [...options, numericDistance].sort((a, b) => a - b)
      : options;
  }, [appConfig?.search?.radiusOptions, distance, region]);

  const hasLocation = coords?.length == 2 || Boolean(region);

  // In an area the radius is miles past its outline, so none is "Area only".
  const formatDistance = (value: string) =>
    value === '0'
      ? t(region ? 'search.area_only' : 'search.any')
      : `${value} ${t('search.miles')}`;

  const setDistance = (value: string) => {
    // Only an address search's radius is remembered for the next visit.
    if (!region) persistSearchDistancePreference(value);

    setSearch((prev) => ({
      ...prev,
      searchDistance: value,
    }));

    onValueChange?.(value);
  };

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <Select
        a11yLabel={
          <Label
            htmlFor={DISTANCE_SELECT_TRIGGER_ID}
            className="text-sm font-medium"
          >
            {t('search.radius_placeholder')}:
          </Label>
        }
        contentId={DISTANCE_SELECT_CONTENT_ID}
        disabled={!hasLocation || disabled}
        onValueChange={setDistance}
        value={distance}
      >
        <SelectTrigger id={DISTANCE_SELECT_TRIGGER_ID} className="h-8 w-31.25">
          {/* Explicit children: Radix only fills SelectValue from the selected
              item after mount, which leaves the SSR trigger empty. */}
          <SelectValue placeholder={t('search.radius_placeholder')}>
            {distance ? formatDistance(distance) : undefined}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value="0">{formatDistance('0')}</SelectItem>
            {radiusOptions.map((radius) => (
              <SelectItem key={radius} value={radius.toString()}>
                {formatDistance(radius.toString())}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}

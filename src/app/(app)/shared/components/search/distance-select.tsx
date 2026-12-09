'use client';

import { useAtomValue, useSetAtom } from 'jotai';
import { Radius } from 'lucide-react';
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
  searchLocationAtom,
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
  compact?: boolean;
}

export function DistanceSelect({
  className = '',
  disabled = false,
  onValueChange,
  compact = false,
}: DistanceSelectProps) {
  const { t } = useTranslation('common');

  const appConfig = useAppConfig();
  const setSearch = useSetAtom(searchAtom);
  const coords = useAtomValue(searchCoordinatesAtom);
  const distance = useAtomValue(searchDistanceAtom);
  const region = useAtomValue(searchRegionAtom);
  const location = useAtomValue(searchLocationAtom);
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
  const selected =
    distance && !radiusOptions.includes(Number(distance)) ? '0' : distance;

  // In an area the radius is miles past its outline, so none is "Area only".
  const formatNoDistance = () => {
    if (!region) return t('search.any');
    if (!compact) return t('search.area_only');
    return t('search.in_place', {
      place: location.split(',')[0],
      defaultValue: 'In {{place}}',
    });
  };
  const formatDistance = (value: string) =>
    value === '0'
      ? formatNoDistance()
      : `${value} ${t(compact ? 'search.miles_short' : 'search.miles')}`;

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
      {compact && (
        <Radius className="text-primary size-4 shrink-0" aria-hidden="true" />
      )}
      <Select
        a11yLabel={
          <Label
            htmlFor={DISTANCE_SELECT_TRIGGER_ID}
            className={cn('text-sm font-medium', compact && 'sr-only')}
          >
            {t('search.radius_placeholder')}:
          </Label>
        }
        contentId={DISTANCE_SELECT_CONTENT_ID}
        disabled={!hasLocation || disabled}
        onValueChange={setDistance}
        value={selected}
      >
        <SelectTrigger
          id={DISTANCE_SELECT_TRIGGER_ID}
          className={cn('h-8', compact ? 'w-auto max-w-44 gap-1' : 'w-31.25')}
        >
          {/* Explicit children: Radix only fills SelectValue from the selected
              item after mount, which leaves the SSR trigger empty. */}
          <SelectValue placeholder={t('search.radius_placeholder')}>
            {selected ? formatDistance(selected) : undefined}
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

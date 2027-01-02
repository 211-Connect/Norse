'use client';

import { useAtomValue, useSetAtom } from 'jotai';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import {
  MAX_ADDRESS_DISTANCE_MI,
  MAX_AREA_DISTANCE_MI,
  searchDistance,
} from '@/types/areaSearch';

import { useAppConfig } from '../../hooks/use-app-config';
import {
  DISTANCE_SELECT_CONTENT_ID,
  DISTANCE_SELECT_TRIGGER_ID,
} from '../../lib/aria-constants';
import {
  isPlaceComma,
  radiusLead,
  radiusPhrase,
} from '../../lib/radius-phrase';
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

const SMALL_TABLET_TEXT = 'md:max-lg:text-xs';
const LEAD_TEXT = cn(SMALL_TABLET_TEXT, '@max-[27.5rem]:sr-only');

export interface DistanceSelectProps {
  className?: string;
  triggerClassName?: string;
  disabled?: boolean;
  onValueChange?: (value: string) => void;
  compact?: boolean;
  idSuffix?: string;
  typedAddressMiles?: number;
}

export function DistanceSelect({
  className = '',
  triggerClassName,
  disabled = false,
  onValueChange,
  compact = false,
  idSuffix = '',
  typedAddressMiles,
}: DistanceSelectProps) {
  const { t } = useTranslation('common');

  const appConfig = useAppConfig();
  const setSearch = useSetAtom(searchAtom);
  const coords = useAtomValue(searchCoordinatesAtom);
  const pickedDistance = useAtomValue(searchDistanceAtom);
  const pickedRegion = useAtomValue(searchRegionAtom);
  const hasTypedAddress = typedAddressMiles !== undefined;
  const distance = hasTypedAddress ? typedAddressMiles : pickedDistance;
  const region = hasTypedAddress ? '' : pickedRegion;
  const location = useAtomValue(searchLocationAtom);
  const triggerId = DISTANCE_SELECT_TRIGGER_ID + idSuffix;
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
    const maxDistance = region ? MAX_AREA_DISTANCE_MI : MAX_ADDRESS_DISTANCE_MI;
    const options = baseOptions.filter((value) => value <= maxDistance);
    const current = searchDistance(distance, Boolean(region));

    return current && !options.includes(current)
      ? [...options, current].sort((a, b) => a - b)
      : options;
  }, [appConfig?.search?.radiusOptions, distance, region]);

  const hasLocation = hasTypedAddress || coords?.length == 2 || Boolean(region);
  const current = searchDistance(distance, Boolean(region));
  const selected = current ? String(current) : '0';

  // In an area the radius is miles past its outline, so none is "Area only".
  const formatNoDistance = () => {
    if (!region) return t('search.any');
    if (!compact) return t('search.area_only');
    return t('search.place_borders', {
      place: location.split(',')[0],
      defaultValue: '{{place}} borders',
    });
  };
  const sentenceEnd = () => {
    const { key, fallback, count } = radiusPhrase(region, current ?? 0);
    return t(key, { defaultValue: fallback, count });
  };
  const lead = radiusLead(region, current ?? 0);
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
    <div
      className={cn(
        'flex items-center gap-2',
        compact && 'gap-x-1 whitespace-nowrap',
        className,
      )}
    >
      {compact && hasLocation && lead && (
        <>
          {!isPlaceComma(lead) && (
            <span className={LEAD_TEXT}>
              {t(lead.key, { defaultValue: lead.fallback })}
            </span>
          )}
          <span className={LEAD_TEXT}>
            {t('search.located', 'located')}
          </span>
        </>
      )}
      <Select
        a11yLabel={
          <Label
            htmlFor={triggerId}
            className={cn('text-sm font-medium', compact && 'sr-only')}
          >
            {t('search.radius_placeholder')}:
          </Label>
        }
        contentId={DISTANCE_SELECT_CONTENT_ID + idSuffix}
        disabled={!hasLocation || disabled}
        onValueChange={setDistance}
        value={selected}
      >
        <SelectTrigger
          id={triggerId}
          className={cn(
            compact
              ? 'text-primary relative h-auto w-auto justify-start gap-0 border-0 bg-transparent p-0 hover:bg-transparent text-sm font-medium whitespace-nowrap text-left underline shadow-none after:absolute after:inset-x-0 after:-inset-y-3 [&>svg]:hidden'
              : 'h-8 w-31.25',
            compact && SMALL_TABLET_TEXT,
            compact && !current && 'ml-2',
            triggerClassName,
          )}
        >
          {/* Explicit children: Radix only fills SelectValue from the selected
              item after mount, which leaves the SSR trigger empty. */}
          <SelectValue placeholder={t('search.radius_placeholder')}>
            {compact ? sentenceEnd() : formatDistance(selected)}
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

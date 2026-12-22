'use client';

import { useQuery } from '@tanstack/react-query';
import { EarthIcon } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { MapService } from '@/app/(app)/shared/services/map-service';
import { geocodeProximity } from '@/app/(app)/shared/lib/geocode-proximity';
import { retryLookup } from '@/app/(app)/shared/lib/refused-lookup';
import { GeocodeResult } from '@/types/resource';

import { useGeocodingAdapter } from '../use-geocoding-adapter';

const NO_PLACES: GeocodeResult[] = [];

export function everywhereFirst(
  typed: string,
  matchCount: number,
  everywhereLabel: string,
): boolean {
  const text = typed.trim().toLowerCase();
  if (!text || matchCount === 0) return true;
  return everywhereLabel.toLowerCase().startsWith(text);
}

export function firstPlaceIndex(everywhereIsFirst: boolean): number {
  return everywhereIsFirst ? 1 : 0;
}

export function useLocations(
  searchTerm: string,
  excludeEverywhere = false,
  { rankEverywhere = false }: { rankEverywhere?: boolean } = {},
) {
  const adapter = useGeocodingAdapter();
  const appConfig = useAppConfig();
  const { t, i18n } = useTranslation('common');

  const proximity = geocodeProximity(appConfig?.search?.map?.center);

  const { data: places = NO_PLACES, isFetching } = useQuery({
    placeholderData: (prev) => prev,
    queryKey: ['locations', i18n.language, searchTerm, proximity],
    enabled: !!adapter && searchTerm.length > 0,
    queryFn: async () => {
      if (!i18n.language || searchTerm.length === 0 || !adapter) return [];
      return await MapService.forwardGeocode(searchTerm, {
        adapter,
        locale: i18n.language,
        tenantId: appConfig.tenantId,
        proximity,
      });
    },
    retry: retryLookup,
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes
  });

  // `placeholderData` keeps the last answer; an emptied field has no places to
  // offer, or leaving it would pick the previous first suggestion.
  const data = searchTerm.length > 0 ? places : NO_PLACES;

  const additionalLocations = useMemo<GeocodeResult[]>(
    () => [
      {
        type: 'invalid', // Mark as invalid to trigger cookie deletion and empty search
        address: t('search.everywhere', 'Everywhere'),
        coordinates: [0, 0], // Dummy coordinates to satisfy strict type
        country: t('search.everywhere', 'Everywhere'),
        district: t('search.everywhere', 'Everywhere'),
        place: t('search.everywhere', 'Everywhere'),
        postcode: t('search.everywhere', 'Everywhere'),
        region: t('search.everywhere', 'Everywhere'),
        place_type: [],
        bbox: undefined,
      },
    ],
    [t],
  );

  const everywhereLabel = t('search.everywhere', 'Everywhere');
  const everywhereIsFirst =
    !excludeEverywhere &&
    (!rankEverywhere ||
      everywhereFirst(searchTerm, data.length, everywhereLabel));

  const options = useMemo(() => {
    const everywhere = excludeEverywhere
      ? []
      : additionalLocations.map((loc) => ({
          value: loc.address,
          Icon: EarthIcon,
        }));
    const places = data.map((loc) => ({
      value: loc.address,
      Icon: EarthIcon,
    }));
    return everywhereIsFirst
      ? [...everywhere, ...places]
      : [...places, ...everywhere];
  }, [data, additionalLocations, excludeEverywhere, everywhereIsFirst]);

  return { data, options, additionalLocations, isFetching, everywhereIsFirst };
}

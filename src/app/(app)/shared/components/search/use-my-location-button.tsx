'use client';

import { useAtomValue, useSetAtom } from 'jotai';
import { Locate } from 'lucide-react';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { createLogger } from '@/lib/logger';

import { useAppConfig } from '../../hooks/use-app-config';
import { useGeocodingAdapter } from '../../hooks/use-geocoding-adapter';
import { setLocationCookies } from '../../lib/location-cookies';
import { startingDistance } from '../../lib/search-distance-preference';
import { MapService } from '../../services/map-service';
import { deviceAtom } from '../../store/device';
import { searchAtom } from '../../store/search';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';

const log = createLogger('use-my-location-button');

export function UseMyLocationButton({ className }: { className?: string }) {
  const appConfig = useAppConfig();

  const { i18n, t } = useTranslation('common');
  const adapter = useGeocodingAdapter();
  const setSearch = useSetAtom(searchAtom);
  const device = useAtomValue(deviceAtom);
  const showUseMyLocationButtonOnDesktop =
    appConfig.featureFlags.showUseMyLocationButtonOnDesktop;

  const convertGeoLocation = useCallback(
    async (position: GeolocationPosition) => {
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;

      if (!adapter) return;

      const promise = MapService.reverseGeocode(`${lng},${lat}`, {
        locale: i18n.language,
        adapter,
        tenantId: appConfig.tenantId,
      });

      toast.promise(promise, {
        loading: 'Fetching your location...',
        success: (data) => {
          const location = data?.[0];
          if (location) {
            setLocationCookies(location.address, location);

            setSearch((prev) => ({
              ...prev,
              searchLocationGeocode: location,
              searchLocation: location.address,
              searchCoordinates: location.coordinates,
              // Seed prevSearchLocation so useLocations fetches the address
              // and the Autocomplete block UX can activate on the result.
              prevSearchLocation: location.address,
              searchLocationValidationError: '',
              // A reverse-geocoded address is a point: radius search.
              searchRegion: '',
              ...(prev.searchRegion && {
                searchDistance: startingDistance(
                  '',
                  appConfig.search.defaultRadius,
                ),
              }),
            }));

            return 'Successfully fetched your location';
          } else {
            throw new Error();
          }
        },
        error: t('search.geocoding_unable_to_retrieve'),
      });
    },
    [adapter, i18n.language, t, setSearch, appConfig.search.defaultRadius],
  );

  const getUserLocation = useCallback(() => {
    const error = () => {
      toast(t('search.geocoding_error'), {
        description: t('search.geocoding_unable_to_retrieve'),
      });
    };

    if (!navigator.geolocation) {
      log.warn('Geolocation is not supported by this browser');
      toast(t('search.geocoding_error'), {
        description: t('search.geocoding_unsupported'),
      });
    } else {
      navigator.geolocation.getCurrentPosition(convertGeoLocation, error, {
        enableHighAccuracy: true,
        timeout: 5000,
        maximumAge: 0,
      });
    }
  }, [convertGeoLocation, t]);

  if (showUseMyLocationButtonOnDesktop === false && device.isDesktop) {
    return null;
  }

  return (
    <Button
      onClick={getUserLocation}
      onMouseDown={(event) => event.preventDefault()}
      data-dismiss-keep
      className={cn(
        'text-primary hover:bg-primary hover:text-primary-foreground flex h-auto gap-1 text-left whitespace-normal',
        className,
      )}
      aria-label={className ? t('search.use_my_location') : undefined}
      variant="ghost"
      type="button"
    >
      <Locate className="size-4" aria-hidden="true" />
      {className ? (
        <span className="max-sm:sr-only">{t('search.use_my_location')}</span>
      ) : (
        t('search.use_my_location')
      )}
    </Button>
  );
}

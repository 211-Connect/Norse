'use client';

import { useSetAtom } from 'jotai';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { createLogger } from '@/lib/logger';

import { useAppConfig } from '../../hooks/use-app-config';
import { useGeocodingAdapter } from '../../hooks/use-geocoding-adapter';
import { setLocationCookies } from '../../lib/location-cookies';
import { pointSearchState } from '../../lib/point-search-state';
import { MapService } from '../../services/map-service';
import { searchAtom } from '../../store/search';

const log = createLogger('use-my-location-button');

export function useMyLocation() {
  const appConfig = useAppConfig();

  const { i18n, t } = useTranslation('common');
  const adapter = useGeocodingAdapter();
  const setSearch = useSetAtom(searchAtom);

  const saveDeviceLocation = useCallback(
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

            setSearch((prev) =>
              pointSearchState(prev, location, appConfig.search.defaultRadius),
            );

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
      navigator.geolocation.getCurrentPosition(saveDeviceLocation, error, {
        enableHighAccuracy: true,
        timeout: 5000,
        maximumAge: 0,
      });
    }
  }, [saveDeviceLocation, t]);

  return { getUserLocation, available: Boolean(adapter) };
}

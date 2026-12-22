import { useSetAtom } from 'jotai';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useGeocodingAdapter } from '@/app/(app)/shared/hooks/use-geocoding-adapter';
import { setLocationCookies } from '@/app/(app)/shared/lib/location-cookies';
import { pointSearchState } from '@/app/(app)/shared/lib/point-search-state';
import { MapService } from '@/app/(app)/shared/services/map-service';
import { searchAtom } from '@/app/(app)/shared/store/search';
import { createLogger } from '@/lib/logger';

import { locationChanges } from '../v2/landing';
import { useV2Navigate } from '../v2/use-v2-search';

const log = createLogger('useAddLocationAt');

export function useAddLocationAt() {
  const { i18n, t } = useTranslation('common');
  const appConfig = useAppConfig();
  const adapter = useGeocodingAdapter();
  const setSearch = useSetAtom(searchAtom);
  const { write } = useV2Navigate();

  return useCallback(
    async ([lng, lat]: [number, number]) => {
      if (!adapter) return;
      try {
        const [location] = await MapService.reverseGeocode(`${lng},${lat}`, {
          locale: i18n.language,
          adapter,
          tenantId: appConfig.tenantId,
        });
        if (!location) throw new Error('No address at the tapped place');
        setLocationCookies(location.address, location);
        let distance: string | undefined;
        setSearch((previous) => {
          const next = pointSearchState(
            previous,
            location,
            appConfig.search.defaultRadius,
          );
          distance = next.searchDistance;
          return next;
        });
        write({
          ...locationChanges(location.address, location.coordinates, ''),
          ...(Number(distance) > 0 && { distance }),
        });
      } catch (error) {
        log.warn({ err: error }, 'Could not use the tapped place');
        toast(
          t('search.no_address_here', {
            defaultValue: 'No address found there. Try another place.',
          }),
        );
      }
    },
    [adapter, i18n.language, appConfig, setSearch, write, t],
  );
}

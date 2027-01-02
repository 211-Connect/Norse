'use client';

import { useAtomValue } from 'jotai';
import { Locate } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '../../hooks/use-app-config';
import { deviceAtom } from '../../store/device';
import { Button } from '../ui/button';
import { useMyLocation } from './use-my-location';

export function UseMyLocationButton() {
  const appConfig = useAppConfig();
  const { t } = useTranslation('common');
  const device = useAtomValue(deviceAtom);
  const { getUserLocation, available } = useMyLocation();
  const showUseMyLocationButtonOnDesktop =
    appConfig.featureFlags.showUseMyLocationButtonOnDesktop;

  if (showUseMyLocationButtonOnDesktop === false && device.isDesktop) {
    return null;
  }

  return (
    <Button
      onClick={getUserLocation}
      disabled={!available}
      onMouseDown={(event) => event.preventDefault()}
      data-dismiss-keep
      className="text-primary hover:bg-primary hover:text-primary-foreground flex h-auto gap-1 text-left whitespace-normal"
      variant="ghost"
      type="button"
    >
      <Locate className="size-4" aria-hidden="true" />
      {t('search.use_my_location')}
    </Button>
  );
}

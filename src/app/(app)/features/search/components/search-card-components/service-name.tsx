'use client';

import { Typography } from '@/app/(app)/shared/components/ui/typography';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useFlag } from '@/app/(app)/shared/hooks/use-flag';
import { cn } from '@/app/(app)/shared/lib/utils';

import { SearchCardComponentProps } from './types';

export function ServiceNameComponent({ result }: SearchCardComponentProps) {
  const showServiceName = useFlag('showSearchAndResourceServiceName');
  const appConfig = useAppConfig();

  if (!showServiceName || !result.serviceName) {
    return null;
  }

  return (
    <Typography
      className={cn(
        'text-muted-foreground',
        appConfig.featureFlags.enableV2Api && 'max-md:text-lg',
      )}
    >
      {result.serviceName}
    </Typography>
  );
}

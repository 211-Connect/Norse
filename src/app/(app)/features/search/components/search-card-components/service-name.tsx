'use client';

import { Typography } from '@/app/(app)/shared/components/ui/typography';

import { SearchCardComponentProps } from './types';

export function ServiceNameComponent({ result }: SearchCardComponentProps) {
  if (!result.serviceName) {
    return null;
  }

  return (
    <Typography className="text-muted-foreground">
      {result.serviceName}
    </Typography>
  );
}

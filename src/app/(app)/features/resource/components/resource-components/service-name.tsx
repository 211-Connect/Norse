'use client';

import { Typography } from '@/app/(app)/shared/components/ui/typography';
import { Resource } from '@/types/resource';

export function ServiceNameComponent({ resource }: { resource: Resource }) {
  if (!resource.serviceName) {
    return null;
  }

  return (
    <Typography variant="heading" size="sm" textColor="secondary" as="h3">
      {resource.serviceName}
    </Typography>
  );
}

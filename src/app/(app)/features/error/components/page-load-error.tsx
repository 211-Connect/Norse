'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

import { V2ErrorCard } from '@/app/(app)/features/search/components/v2-error-card';

export function PageLoadError() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <V2ErrorCard
      busy={pending}
      onRetry={() => startTransition(() => router.refresh())}
    />
  );
}

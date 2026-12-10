'use client';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { useV2Search } from '../v2/use-v2-search';
import { v2ResultsPending } from '../v2/v2-results';
import { useV2Failure } from './v2-failure-context';

export function useV2ResultsPending(): boolean {
  const appConfig = useAppConfig();
  const { data, placeBlocked, query } = useV2Search();
  const { failed } = useV2Failure();
  return v2ResultsPending({
    v2On: appConfig?.featureFlags?.enableV2Api === true,
    query,
    data,
    failed,
    placeBlocked,
  });
}

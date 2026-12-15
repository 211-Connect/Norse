import type { AppConfig } from '@/types/appConfig';

export const isV2Enabled = (
  appConfig: Pick<AppConfig, 'featureFlags'> | null | undefined,
): boolean => appConfig?.featureFlags?.enableV2Api === true;

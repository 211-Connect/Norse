export const isV2Enabled = (
  appConfig: { featureFlags?: { enableV2Api?: boolean } } | null | undefined,
): boolean => appConfig?.featureFlags?.enableV2Api === true;

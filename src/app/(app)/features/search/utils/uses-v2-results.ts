export const usesV2Results = (
  appConfig: { featureFlags?: { enableV2Api?: boolean } } | null | undefined,
) => appConfig?.featureFlags?.enableV2Api === true;

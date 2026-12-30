export const PROJECTS_OUTSIDE_CI: Record<string, string> = {
  'alarm-v2-api':
    'proves that the v2 API checks fail on a broken API; run it by hand after a check changes',
  'direct-v2-api':
    'calls Norse-API itself and needs E2E_V2_API_URL, such as a local API; no dev URL is set in CI',
};

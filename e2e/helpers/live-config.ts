import { getPublicBaseUrl } from '../fixtures/tenants';
import { PAGE_LOAD_TIMEOUT_MS } from '../timeouts';
import { publicSiteUrl } from './dev-access';
import { e2eBypassToken, E2E_BYPASS_HEADER } from './e2e-bypass';

const FEATURE_FLAGS_ENV = 'E2E_SITE_FEATURE_FLAGS';

export type FeatureFlags = Record<string, unknown>;

export function parseFeatureFlags(html: string): FeatureFlags {
  const serialized = /featureFlags\\?":(\{[^{}]*\})/.exec(html)?.[1];
  if (!serialized) throw new Error('No featureFlags in the page');
  return JSON.parse(serialized.replaceAll('\\"', '"'));
}

async function fetchFeatureFlags(): Promise<FeatureFlags> {
  const url = publicSiteUrl('en');
  const token = e2eBypassToken();
  try {
    const response = await fetch(url, {
      headers: token ? { [E2E_BYPASS_HEADER]: token } : {},
      signal: AbortSignal.timeout(PAGE_LOAD_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return parseFeatureFlags(await response.text());
  } catch (cause) {
    throw new Error(
      `Could not read the site config of ${getPublicBaseUrl()} from ${url}`,
      { cause },
    );
  }
}

export async function loadSiteFeatureFlags(): Promise<void> {
  process.env[FEATURE_FLAGS_ENV] = JSON.stringify(await fetchFeatureFlags());
}

export function isV2SearchEnabled(): boolean {
  const flags = process.env[FEATURE_FLAGS_ENV];
  if (!flags) throw new Error('The site config is read in global setup only');
  return (JSON.parse(flags) as FeatureFlags).enableV2Api === true;
}

export function isLocationRequired(): boolean {
  const flags = process.env[FEATURE_FLAGS_ENV];
  if (!flags) throw new Error('The site config is read in global setup only');
  return (JSON.parse(flags) as FeatureFlags).requireUserLocation === true;
}

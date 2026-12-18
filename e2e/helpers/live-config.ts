import { getPublicBaseUrl } from '../fixtures/tenants';
import { PAGE_LOAD_TIMEOUT_MS } from '../timeouts';
import { publicSiteUrl } from './dev-access';
import { e2eBypassToken, E2E_BYPASS_HEADER } from './e2e-bypass';

const FEATURE_FLAGS_ENV = 'E2E_SITE_FEATURE_FLAGS';
const APP_CONFIG_ENV = 'E2E_SITE_APP_CONFIG';

export type FeatureFlags = Record<string, unknown>;

export function parseFeatureFlags(html: string): FeatureFlags {
  const serialized = /featureFlags\\?":(\{[^{}]*\})/.exec(html)?.[1];
  if (!serialized) throw new Error('No featureFlags in the page');
  return JSON.parse(serialized.replaceAll('\\"', '"'));
}

export type SiteConfig = Record<string, any>;

export function parseAppConfig(html: string): SiteConfig {
  const text = html.replaceAll('\\"', '"');
  const marker = '"appConfig":';
  const start = text.indexOf(marker);
  if (start < 0) throw new Error('No appConfig in the page');
  const from = start + marker.length;
  let depth = 0;
  let inString = false;
  for (let i = from; i < text.length; i += 1) {
    const char = text[i];
    if (inString) {
      if (char === '\\') i += 1;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}' && (depth -= 1) === 0) {
      return JSON.parse(text.slice(from, i + 1));
    }
  }
  throw new Error('The appConfig in the page does not end');
}

async function fetchSitePage(): Promise<string> {
  const url = publicSiteUrl('en');
  const token = e2eBypassToken();
  try {
    const response = await fetch(url, {
      headers: token ? { [E2E_BYPASS_HEADER]: token } : {},
      signal: AbortSignal.timeout(PAGE_LOAD_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } catch (cause) {
    throw new Error(
      `Could not read the site config of ${getPublicBaseUrl()} from ${url}`,
      { cause },
    );
  }
}

export async function loadSiteFeatureFlags(): Promise<void> {
  const html = await fetchSitePage();
  process.env[FEATURE_FLAGS_ENV] = JSON.stringify(parseFeatureFlags(html));
  process.env[APP_CONFIG_ENV] = JSON.stringify(parseAppConfig(html));
}

export function getSiteConfig(): SiteConfig {
  const config = process.env[APP_CONFIG_ENV];
  if (!config) throw new Error('The site config is read in global setup only');
  return JSON.parse(config) as SiteConfig;
}

export function isV2SearchEnabled(): boolean {
  const flags = process.env[FEATURE_FLAGS_ENV];
  if (!flags) throw new Error('The site config is read in global setup only');
  return (JSON.parse(flags) as FeatureFlags).enableV2Api === true;
}

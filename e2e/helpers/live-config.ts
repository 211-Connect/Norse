import en from '../../public/locales/en/common.json' with { type: 'json' };
import {
  getPublicBaseUrl,
  isV2SearchEnabledForCurrentTenant,
} from '../fixtures/tenants';
import { PAGE_LOAD_TIMEOUT_MS } from '../timeouts';
import { publicSiteUrl } from './dev-access';
import { e2eBypassToken, E2E_BYPASS_HEADER } from './e2e-bypass';

const FEATURE_FLAGS_ENV = 'E2E_SITE_FEATURE_FLAGS';
const APP_CONFIG_ENV = 'E2E_SITE_APP_CONFIG';
const QUERY_PLACEHOLDER_ENV = 'E2E_SITE_QUERY_PLACEHOLDER';

export type FeatureFlags = Record<string, unknown>;

export function parseFeatureFlags(html: string): FeatureFlags {
  const serialized = /featureFlags\\?":(\{[^{}]*\})/.exec(html)?.[1];
  if (!serialized) throw new Error('No featureFlags in the page');
  return JSON.parse(serialized.replaceAll('\\"', '"'));
}

export type SiteConfig = Record<string, any>;

function readFlight(html: string): string {
  return [...html.matchAll(/__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)]
    .map(([, chunk]) => JSON.parse(chunk))
    .join('');
}

export function parseAppConfig(html: string): SiteConfig {
  const text = readFlight(html);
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

export function parseQueryPlaceholder(html: string): string {
  const flight = readFlight(html);
  if (!/"texts":\{/.test(flight)) throw new Error('No site texts in the page');
  const literal = /"queryInputPlaceholder":("(?:[^"\\]|\\.)*")/.exec(
    flight,
  )?.[1];
  const configured: string = literal ? JSON.parse(literal) : '';
  return configured && configured !== '$undefined'
    ? configured
    : en.search.query_placeholder;
}

async function fetchHomePage(): Promise<string> {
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

export async function loadSiteConfig(): Promise<void> {
  const html = await fetchHomePage();
  process.env[FEATURE_FLAGS_ENV] = JSON.stringify(parseFeatureFlags(html));
  process.env[QUERY_PLACEHOLDER_ENV] = parseQueryPlaceholder(html);
  process.env[APP_CONFIG_ENV] = JSON.stringify(parseAppConfig(html));
}

function readLoadedConfig(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error('The site config is read in global setup only');
  return value;
}

export function getSiteConfig(): SiteConfig {
  return JSON.parse(readLoadedConfig(APP_CONFIG_ENV)) as SiteConfig;
}

export function siteQueryPlaceholder(): string {
  return readLoadedConfig(QUERY_PLACEHOLDER_ENV);
}

export function isV2SearchLive(): boolean {
  const flags: FeatureFlags = JSON.parse(readLoadedConfig(FEATURE_FLAGS_ENV));
  return flags.enableV2Api === true;
}

export const isV2SearchEnabled = isV2SearchEnabledForCurrentTenant;

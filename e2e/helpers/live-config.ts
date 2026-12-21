import en from '../../public/locales/en/common.json' with { type: 'json' };
import {
  getPublicBaseUrl,
  isV2SearchEnabledForCurrentTenant,
} from '../fixtures/tenants';
import { expect, type Page } from '@playwright/test';

import { PAGE_LOAD_TIMEOUT_MS, SEARCH_NAV_TIMEOUT_MS } from '../timeouts';
import { publicSiteUrl } from './dev-access';
import { e2eBypassToken, E2E_BYPASS_HEADER } from './e2e-bypass';

const FEATURE_FLAGS_ENV = 'E2E_SITE_FEATURE_FLAGS';
const QUERY_PLACEHOLDER_ENV = 'E2E_SITE_QUERY_PLACEHOLDER';

export type FeatureFlags = Record<string, unknown>;

export function parseFeatureFlags(html: string): FeatureFlags {
  const serialized = /featureFlags\\?":(\{[^{}]*\})/.exec(html)?.[1];
  if (!serialized) throw new Error('No featureFlags in the page');
  return JSON.parse(serialized.replaceAll('\\"', '"'));
}

export function parseQueryPlaceholder(html: string): string {
  const flight = [
    ...html.matchAll(/__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g),
  ]
    .map(([, chunk]) => JSON.parse(chunk))
    .join('');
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
}

function readLoadedConfig(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error('The site config is read in global setup only');
  return value;
}

function liveFeatureFlag(name: string): boolean {
  const flags: FeatureFlags = JSON.parse(readLoadedConfig(FEATURE_FLAGS_ENV));
  return flags[name] === true;
}

export function isV2SearchLive(): boolean {
  return liveFeatureFlag('enableV2Api');
}

export function isLocationRequiredLive(): boolean {
  return liveFeatureFlag('requireUserLocation');
}

export function isV2SearchEnabled(): boolean {
  if (!process.env.E2E_TENANT_KEY) {
    throw new Error(
      'Set E2E_TENANT_KEY: v2 tests never skip on a guessed site',
    );
  }
  return isV2SearchEnabledForCurrentTenant();
}

export async function expectV2SearchShown(page: Page) {
  await expect(
    page
      .getByTestId('search-inline-input')
      .or(page.getByTestId('landing-input'))
      .or(page.locator('[data-step]'))
      .filter({ visible: true })
      .first(),
    'v2 search box or guide on a site with version2Enabled',
  ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
}

export function siteQueryPlaceholder(): string {
  return readLoadedConfig(QUERY_PLACEHOLDER_ENV);
}

export function isLocationRequired(): boolean {
  const flags = process.env[FEATURE_FLAGS_ENV];
  if (!flags) throw new Error('The site config is read in global setup only');
  return (JSON.parse(flags) as FeatureFlags).requireUserLocation === true;
}

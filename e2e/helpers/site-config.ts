import type { APIRequestContext } from '@playwright/test';

import { baseURL } from '../../playwright.config';
import { PAGE_LOAD_TIMEOUT_MS } from '../timeouts';

export type SafeExitConfig = {
  enabled: boolean;
  text?: string;
  url?: string;
  target?: string;
};

export type SiteConfig = { safeExit: SafeExitConfig; v2SearchEnabled: boolean };

function readJsonAfter(html: string, key: string): Record<string, unknown> {
  const serialized = new RegExp(`${key}\\\\?":(\\{[^{}]*\\})`).exec(html)?.[1];
  if (!serialized) throw new Error(`No ${key} in the page`);
  return JSON.parse(serialized.replaceAll('\\"', '"'));
}

/**
 * The site's own config for one locale, read from the HTML the server sends.
 * A page that does not answer, or carries no config, fails the run.
 */
export async function readSiteConfig(
  request: APIRequestContext,
  locale: string,
): Promise<SiteConfig> {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const response = await request.get(new URL(`${locale}/`, base).href, {
    timeout: PAGE_LOAD_TIMEOUT_MS,
  });
  if (!response.ok()) {
    throw new Error(`Site config of /${locale}/: HTTP ${response.status()}`);
  }
  const html = await response.text();
  return {
    safeExit: readJsonAfter(html, 'safeExit') as SafeExitConfig,
    v2SearchEnabled: readJsonAfter(html, 'featureFlags').enableV2Api === true,
  };
}

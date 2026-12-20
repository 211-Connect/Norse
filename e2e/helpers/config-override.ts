import type { Page } from '@playwright/test';

import { baseURL } from '../../playwright.config';
import { e2eBypassHeaders } from './e2e-bypass';
import { getSiteConfig, type SiteConfig } from './live-config';

const PUSH_PATTERN =
  /(<script[^>]*>self\.__next_f\.push\()(\[[\s\S]*?\])(\)<\/script>)/g;
const CONFIG_MARKER = '"appConfig":';
const CARD_LAYOUT_PROP = '"cardLayout":[';

function endOfJson(text: string, from: number, open: string, close: string) {
  let depth = 0;
  let inString = false;
  for (let i = from; i < text.length; i += 1) {
    const char = text[i];
    if (inString) {
      if (char === '\\') i += 1;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === open) depth += 1;
    else if (char === close && (depth -= 1) === 0) return i + 1;
  }
  throw new Error('A JSON value in the page does not end');
}

function replaceCardLayout(flight: string, layout: unknown): string {
  let result = flight;
  let at = result.indexOf(CARD_LAYOUT_PROP);
  while (at >= 0) {
    const from = at + CARD_LAYOUT_PROP.length - 1;
    const to = endOfJson(result, from, '[', ']');
    const next = JSON.stringify(layout);
    result = result.slice(0, from) + next + result.slice(to);
    at = result.indexOf(CARD_LAYOUT_PROP, from + next.length);
  }
  return result;
}

function replaceConfig(
  flight: string,
  mutate: (config: SiteConfig) => void,
): string {
  const at = flight.indexOf(CONFIG_MARKER);
  if (at < 0) {
    if (flight.includes('"featureFlags":{')) {
      throw new Error(
        'The page carries site settings, but no appConfig marker',
      );
    }
    return flight;
  }
  const from = at + CONFIG_MARKER.length;
  const to = endOfJson(flight, from, '{', '}');
  const config = JSON.parse(flight.slice(from, to)) as SiteConfig;
  mutate(config);
  return flight.slice(0, from) + JSON.stringify(config) + flight.slice(to);
}

function rewritePushes(
  html: string,
  change: (flight: string) => string,
): string {
  return html.replace(PUSH_PATTERN, (whole, open, array, close) => {
    const push = JSON.parse(array) as [number, string];
    if (typeof push[1] !== 'string') return whole;
    const changed = change(push[1]);
    if (changed === push[1]) return whole;
    push[1] = changed;
    return `${open}${JSON.stringify(push).replaceAll('</', '<\\/')}${close}`;
  });
}

/**
 * Returns the page's HTML with its `appConfig` (the props the app hands to its
 * client components, in the Next.js flight data) changed by `mutate`, and the
 * `cardLayout` prop that the search page copies from it changed to match.
 * Throws when the page carries no appConfig, so a changed page never passes
 * as an unchanged one.
 */
export function rewriteAppConfig(
  html: string,
  mutate: (config: SiteConfig) => void,
  cardLayout?: unknown,
): string {
  let found = 0;
  const withConfig = rewritePushes(html, (flight) => {
    if (!flight.includes(CONFIG_MARKER)) return flight;
    found += 1;
    return replaceConfig(flight, mutate);
  });
  if (found !== 1) {
    throw new Error(`Expected one appConfig in the page, found ${found}`);
  }
  return cardLayout === undefined
    ? withConfig
    : rewritePushes(withConfig, (flight) =>
        replaceCardLayout(flight, cardLayout),
      );
}

export type ConfigChange = (config: SiteConfig) => void;

/**
 * Every page of the site loads with `change` applied to its config, so a test
 * can show one setting with a value the live site does not have. The site is
 * not written to; only this page's copy of the response changes. Client-side
 * page changes (the app's own data requests for a page) get the same change.
 * Returns a function that swaps the change, for a test that shows a setting on
 * and then off on a site where either value may be the live one.
 */
export async function overrideSiteConfig(
  page: Page,
  first: ConfigChange,
): Promise<(next: ConfigChange) => void> {
  const live = getSiteConfig();
  let mutate = first;
  const cardLayoutOf = () => {
    const target = structuredClone(live);
    mutate(target);
    return JSON.stringify(target.search?.cardLayout) !==
      JSON.stringify(live.search?.cardLayout)
      ? { layout: target.search.cardLayout }
      : undefined;
  };

  await page.route(
    (url) => url.origin === new URL(baseURL).origin,
    async (route) => {
      const request = route.request();
      const isDocument = request.resourceType() === 'document';
      const isFlight = request.headers()['rsc'] === '1';
      if (!isDocument && !isFlight) return route.fallback();
      try {
        const response = await route.fetch({
          headers: { ...request.headers(), ...e2eBypassHeaders() },
        });
        const type = response.headers()['content-type'] ?? '';
        const changedLayout = cardLayoutOf();
        if (isDocument && type.includes('text/html')) {
          const body = rewriteAppConfig(
            await response.text(),
            mutate,
            changedLayout?.layout,
          );
          return await route.fulfill({ response, body });
        }
        if (isFlight && type.includes('text/x-component')) {
          let body = replaceConfig(await response.text(), mutate);
          if (changedLayout) {
            body = replaceCardLayout(body, changedLayout.layout);
          }
          return await route.fulfill({ response, body });
        }
        return await route.fulfill({ response });
      } catch (error) {
        const ended = /disposed|closed|Test ended/i.test(String(error));
        if (page.isClosed() || ended) return;
        await route.abort('failed').catch(() => undefined);
        throw error;
      }
    },
  );
  return (next) => {
    mutate = next;
  };
}

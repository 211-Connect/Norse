import en from '../../public/locales/en/common.json' with { type: 'json' };
import {
  getPublicBaseUrl,
  isV2SearchEnabledForCurrentTenant,
} from '../fixtures/tenants';
import { PAGE_LOAD_TIMEOUT_MS } from '../timeouts';
import { publicSiteUrl } from './dev-access';
import { e2eBypassToken, E2E_BYPASS_HEADER } from './e2e-bypass';

const FEATURE_FLAGS_ENV = 'E2E_SITE_FEATURE_FLAGS';
const DEFAULT_RADIUS_ENV = 'E2E_SITE_DEFAULT_RADIUS';
const QUERY_PLACEHOLDER_ENV = 'E2E_SITE_QUERY_PLACEHOLDER';
const RESULTS_LIMIT_ENV = 'E2E_SITE_RESULTS_LIMIT';
const NOINDEX_ENV = 'E2E_SITE_NOINDEX';
const CARD_COMPONENTS_ENV = 'E2E_SITE_CARD_COMPONENTS';
const SAFE_EXIT_ENV = 'E2E_SITE_SAFE_EXIT';
const HOME_ALERT_ENV = 'E2E_SITE_HOME_ALERT';
const TOOLTIP_BADGE_ENV = 'E2E_SITE_TOOLTIP_BADGE';

export type TooltipBadge = { label: string; tooltip: string };

export type FeatureFlags = Record<string, unknown>;

export function parseFeatureFlags(html: string): FeatureFlags {
  const serialized = /featureFlags\\?":(\{[^{}]*\})/.exec(html)?.[1];
  if (!serialized) throw new Error('No featureFlags in the page');
  return JSON.parse(serialized.replaceAll('\\"', '"'));
}

function readFlight(html: string): string {
  return [...html.matchAll(/__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)]
    .map(([, chunk]) => JSON.parse(chunk))
    .join('');
}

export function parseNoindex(html: string): boolean {
  return /"noindex":true/.test(readFlight(html));
}

export function parseCardComponents(html: string): string[] | null {
  const flight = readFlight(html);
  const start = /"cardLayout":(?=\[)/.exec(flight);
  if (!start) return null;
  const rest = flight.slice(start.index + start[0].length);
  const end = /\}\](?=[,}])/.exec(rest);
  if (!end) throw new Error('Unreadable card layout in the page');
  const items: { componentId: string }[] = JSON.parse(
    rest.slice(0, end.index + end[0].length),
  );
  return items.map((item) => item.componentId);
}

function readSiteFlight(html: string): string {
  const flight = readFlight(html);
  if (!/"texts":\{/.test(flight)) throw new Error('No site config in the page');
  return flight;
}

export function parseSafeExit(html: string): boolean {
  return /"safeExit":\{"enabled":true/.test(readSiteFlight(html));
}

export function parseHomeAlert(html: string): boolean {
  return /"alerts":\[\{/.test(readSiteFlight(html));
}

export function parseDefaultRadius(html: string): number {
  const configured = /"defaultRadius":(\d+)/.exec(readFlight(html))?.[1];
  return configured === undefined ? 10 : Number(configured);
}

export function parseResultsLimit(html: string): number {
  const configured = /"resultsLimit":(\d+)/.exec(readSiteFlight(html))?.[1];
  if (!configured) throw new Error('No results limit in the page');
  return Number(configured);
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

export function parseTooltipBadge(html: string): TooltipBadge | null {
  const match = /"badgeLabel":"([^"\\{]+)","tooltip":"([^"\\{]+)"/.exec(
    readFlight(html),
  );
  return match ? { label: match[1], tooltip: match[2] } : null;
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
  process.env[SAFE_EXIT_ENV] = JSON.stringify(parseSafeExit(html));
  process.env[HOME_ALERT_ENV] = JSON.stringify(parseHomeAlert(html));
  process.env[DEFAULT_RADIUS_ENV] = String(parseDefaultRadius(html));
  process.env[RESULTS_LIMIT_ENV] = String(parseResultsLimit(html));
  process.env[NOINDEX_ENV] = JSON.stringify(parseNoindex(html));
  process.env[CARD_COMPONENTS_ENV] = JSON.stringify(parseCardComponents(html));
  process.env[TOOLTIP_BADGE_ENV] = JSON.stringify(parseTooltipBadge(html));
}

function readLoadedConfig(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error('The site config is read in global setup only');
  return value;
}

export function isLocationRequired(): boolean {
  const flags: FeatureFlags = JSON.parse(readLoadedConfig(FEATURE_FLAGS_ENV));
  return flags.requireUserLocation === true;
}

export function isSafeExitOn(): boolean {
  return JSON.parse(readLoadedConfig(SAFE_EXIT_ENV)) === true;
}

export function hasSiteAlert(): boolean {
  return JSON.parse(readLoadedConfig(HOME_ALERT_ENV)) === true;
}

export function siteDefaultRadius(): number {
  return Number(readLoadedConfig(DEFAULT_RADIUS_ENV));
}

export function siteResultsLimit(): number {
  return Number(readLoadedConfig(RESULTS_LIMIT_ENV));
}

export function siteQueryPlaceholder(): string {
  return readLoadedConfig(QUERY_PLACEHOLDER_ENV);
}

export function isSiteNoindex(): boolean {
  return JSON.parse(readLoadedConfig(NOINDEX_ENV)) === true;
}

export function cardLayoutShows(componentId: string): boolean {
  const configured: string[] | null = JSON.parse(
    readLoadedConfig(CARD_COMPONENTS_ENV),
  );
  return configured === null || configured.includes(componentId);
}

export function siteTooltipBadge(): TooltipBadge | null {
  return JSON.parse(readLoadedConfig(TOOLTIP_BADGE_ENV));
}

export function isV2SearchLive(): boolean {
  const flags: FeatureFlags = JSON.parse(readLoadedConfig(FEATURE_FLAGS_ENV));
  return flags.enableV2Api === true;
}

export const isV2SearchEnabled = isV2SearchEnabledForCurrentTenant;

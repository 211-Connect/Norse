import { bareHost } from '@/utils/canonicalHost';

/**
 * Which links a tenant may shorten, text and redirect to: only its own
 * (docs/public-endpoint-protection.md). Pure.
 */

type TenantDomains = { trustedDomains?: { domain: string }[] | null };

/** The hosts a tenant is served on, plus those of the current request. */
export function tenantHosts(
  tenant: TenantDomains | null | undefined,
  requestHosts: readonly (string | null | undefined)[] = [],
): Set<string> {
  return new Set(
    [
      ...(tenant?.trustedDomains ?? []).map(({ domain }) => domain),
      ...requestHosts,
    ]
      .map((host) => bareHost(host ?? ''))
      .filter(Boolean),
  );
}

function parseWebUrl(value: unknown): URL | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    const isWeb = url.protocol === 'https:' || url.protocol === 'http:';
    return isWeb && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

/** Whether `value` is an http(s) link to one of `hosts`. */
export function isTenantUrl(
  value: unknown,
  hosts: ReadonlySet<string>,
): value is string {
  const url = parseWebUrl(value);
  return url !== null && hosts.has(url.hostname.toLowerCase());
}

/**
 * Where a stored short link may send a visitor. A link to one of the
 * tenant's hosts is followed as it is. Any other host is replaced by
 * `origin`, keeping the path: links made on a domain the tenant has since
 * left keep working, and a link to a foreign site cannot leave this one.
 * Null when it is not a web link.
 */
export function shareTarget(
  stored: string,
  hosts: ReadonlySet<string>,
  origin: string,
): string | null {
  const url = parseWebUrl(stored);
  if (!url) return null;
  if (hosts.has(url.hostname.toLowerCase())) return stored;
  // One leading slash: `//host` would be a link to another site.
  const path = `/${url.pathname.replace(/^[/\\]+/, '')}`;
  return `${origin}${path}${url.search}${url.hash}`;
}

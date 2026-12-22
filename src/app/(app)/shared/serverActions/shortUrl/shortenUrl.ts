'use server';

import { getApiHeaders } from '@/lib/api';
import { shortUrlApiClient } from '@/lib/api/clients';
import { guardAction, requestTenantHosts } from '@/lib/public-endpoint';
import { isTenantUrl } from '@/lib/public-endpoint/share-links';

const MAX_URL_LENGTH = 8_000;

/**
 * The ID of a short link to a page of this site, for the Share dialog. Only
 * the tenant's own hosts are accepted: a short link carries the tenant's
 * domain, so one to another site would be a phishing link. Null when refused;
 * the dialog then shares the full address.
 */
export async function shortenUrl(
  url: string,
  clientTenantId: string,
): Promise<string | null> {
  const guard = await guardAction({
    endpoint: 'short_url',
    access: 'any-public-page',
    clientTenantId,
    limit: 'shortUrl',
  });
  if (!guard.ok) return null;
  const { tenant, tenantId } = guard;

  if (!isTenantUrl(url, await requestTenantHosts(tenant))) return null;
  if (url.length > MAX_URL_LENGTH) return null;

  const response =
    await shortUrlApiClient.shortUrlControllerGetOrCreateShortUrl(
      { url },
      { headers: await getApiHeaders(tenantId) },
    );

  const shortUrl = response.data?.url;
  if (!shortUrl) {
    return null;
  }

  // Backend shouldn't return frontend URLs really,
  // keep it straightforward and backwards compatible
  // by extracting the ID from the short URL.
  const id = shortUrl.split('/').pop();

  return id ?? null;
}

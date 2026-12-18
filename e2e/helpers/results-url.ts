import { baseURL } from '../../playwright.config';
import { getCurrentTenant } from '../fixtures/tenants';

const SEATTLE = { location: 'Seattle', coords: '-122.3321,47.6062' };

/** Results page of the tenant's broad query near Seattle, opened by address. */
export function resultsPageUrl(query?: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL('en/search', base);
  url.searchParams.set('query', query ?? getCurrentTenant().broadQuery);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', SEATTLE.location);
  url.searchParams.set('coords', SEATTLE.coords);
  return url.href;
}

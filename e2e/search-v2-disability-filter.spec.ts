import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  openTextSearch,
  SEATTLE,
  test,
  hasWashingtonV2Data,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** A facet key with `&` reaches the search, so its filter is applied. */

const tenant = getCurrentTenant();

// A person filtering by a disability or health condition wants only services that match.
test('a disability filter that nothing matches leaves no result', async ({
  page,
}) => {
  test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
  await openTextSearch(page, tenant.broadQuery);
  await expect(page.getByTestId('resource-link').first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await openTextSearch(page, tenant.broadQuery, {
    ...SEATTLE,
    'filters[disabilities_&_health_conditions][0]': 'no such condition',
  });
  await expect(page.getByTestId('clear-filters-prompt')).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await expect(page.getByTestId('resource-link')).toHaveCount(0);
});

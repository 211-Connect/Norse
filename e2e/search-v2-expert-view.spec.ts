import { hasTestCredentials } from './env';
import {
  expect,
  loginViaKeycloak,
  openTextSearch,
  parseFeatureFlags,
  test,
  v2Url,
  hasWashingtonV2Data,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * The logged-in view. With the client switch off a signed-in person on a
 * computer sees the question open; with it on, the question starts closed.
 */

// A logged-in expert wants no question in the way when their site turns that on,
// and no change when it is off.
test('a signed-in person sees the question as the client switch sets it', async ({
  page,
}) => {
  test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
  test.skip(!hasTestCredentials, 'no test credentials');
  await page.setViewportSize({ width: 1280, height: 900 });
  await loginViaKeycloak(page);
  const home = await page.request.get(v2Url(''));
  const expert = parseFeatureFlags(await home.text()).enableExpertView === true;

  await openTextSearch(page, 'food');
  const question = page
    .getByTestId('search-refine-question')
    .filter({ visible: true })
    .first();
  await expect(question).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  const option = question.getByTestId('option-card').first();
  if (expert) {
    await expect(question.getByTestId('refine-expand')).toContainText(
      'Click to expand',
    );
    await expect(option).toBeHidden();
  } else await expect(option).toBeVisible();
});

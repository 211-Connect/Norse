import { hasTestCredentials } from './env';
import {
  expect,
  loginViaKeycloak,
  openTextSearch,
  parseFeatureFlags,
  SEATTLE,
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

// A signed-in person on a computer must be able to read which place the results
// serve. They saw the name cut to nothing, the question open and then close while
// the page loaded, and a Spanish button that read "transparent filters".
test('the logged-in view keeps the place name, the closed question and the Spanish wording', async ({
  page,
}) => {
  test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
  test.skip(!hasTestCredentials, 'no test credentials');
  await loginViaKeycloak(page);
  const home = await page.request.get(v2Url(''));
  test.skip(
    parseFeatureFlags(await home.text()).enableExpertView !== true,
    'the logged-in view is off on this site',
  );
  await page.addInitScript(() => {
    const look = () => {
      for (const card of document.querySelectorAll(
        '[data-testid="option-card"]',
      ))
        if (
          card.getClientRects().length &&
          getComputedStyle(card).borderTopWidth !== '0px'
        ) {
          seen.disconnect();
          document.documentElement.dataset.sawOpenQuestion = 'yes';
        }
    };
    const seen = new MutationObserver(look);
    seen.observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
    });
  });
  const search = { query: 'food', query_type: 'text', ...SEATTLE };

  for (const width of [1024, 1100, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(v2Url('search', search));
    await expect(
      page.getByTestId('refine-expand').filter({ visible: true }).first(),
    ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(
      page.locator('html'),
      `the question showed open while the page loaded at ${width}`,
    ).not.toHaveAttribute('data-saw-open-question', 'yes');
    const name = page
      .getByTestId('search-serving-sentence')
      .filter({ visible: true })
      .first()
      .locator('[data-place] button span');
    await expect
      .poll(
        () =>
          name.evaluate(
            (el) => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth,
          ),
        { message: `the place name is cut at ${width}` },
      )
      .toBe(true);
  }

  await page.getByTestId('refine-expand').filter({ visible: true }).click();
  await expect(
    page.locator('html'),
    'the check for an open question sees no question at all',
  ).toHaveAttribute('data-saw-open-question', 'yes');

  const spanish = new URL(v2Url('search', search));
  spanish.pathname = '/es/search';
  await page.goto(spanish.href);
  await expect(
    page.getByRole('button', { name: 'Borrar filtros' }).filter({
      visible: true,
    }),
  ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
});

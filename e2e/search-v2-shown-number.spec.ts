import {
  expect,
  expectOneCardPerCountedService,
  hasWashingtonV2Data,
  loadEveryCard,
  matchesCount,
  openTextSearch,
  pickFromMatches,
  SEATTLE,
  test,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

const SEARCHES: {
  name: string;
  query: string;
  params: Record<string, string>;
  list?: string;
}[] = [
  {
    name: 'one organization',
    query: 'salvation army yakima',
    params: {
      location: 'Yakima, Washington',
      coords: '-120.5059,46.6021',
      organization_name: 'Salvation Army',
    },
  },
  { name: 'words', query: 'diapers', params: SEATTLE },
  {
    name: 'a category',
    query: 'BD',
    params: { ...SEATTLE, query_type: 'taxonomy' },
  },
  {
    name: 'a need list',
    query: 'i need help',
    params: { ...SEATTLE, needs: 'N-FOD,N-HOU', query_type: 'hybrid' },
    list: 'Food',
  },
];

// A person reading the number above the list wants to find exactly that many services below it, so that no service is missing or counted twice.
for (const width of [390, 1280]) {
  for (const { name, query, params, list } of SEARCHES) {
    test(`at ${width} ${name} shows as many cards as its number says`, async ({
      page,
    }) => {
      test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
      await page.setViewportSize({ width, height: 900 });
      await openTextSearch(page, query, params);
      await expect(page.getByTestId('resource-link').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      if (list) {
        await pickFromMatches(page, new RegExp(`^${list} \\(`));
        await expect(page.getByTestId('matches-select')).toContainText(list, {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
      }
      await expect
        .poll(() => matchesCount(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
        .toBeGreaterThan(0);
      const total = await matchesCount(page);
      await loadEveryCard(page);
      await expectOneCardPerCountedService(page, total);
    });
  }
}

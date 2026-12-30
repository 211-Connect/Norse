// Region ids Norse accepts (docs/area-search.md, docs/landing-pages.md "Regions").
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { landingBaseParams } from '../src/app/(app)/features/landing-pages/lib/search';
import { validateRegions } from '../src/payload/utilities/validateRegions';
import { isPageRegionId, isRegionId } from '../src/types/areaSearch';

const validate = (value: unknown) =>
  (validateRegions as (value: unknown) => string | true)(value);

test('states, counties, Census places and GNIS communities are page regions', () => {
  for (const id of [
    'state:WA',
    'county:53033',
    'place:5363000',
    'place:gnis:01522828',
  ]) {
    assert.equal(isRegionId(id), true, id);
    assert.equal(isPageRegionId(id), true, id);
  }
});

test('a ZIP is searchable but has no page', () => {
  assert.equal(isRegionId('zip:98101'), true);
  assert.equal(isPageRegionId('zip:98101'), false);
});

test('malformed ids are refused', () => {
  for (const id of [
    'place:gnis:1522828',
    'place:gnis:015228281',
    'place:gnis:',
    'place:01522828',
    'gnis:01522828',
    '',
    null,
    undefined,
  ]) {
    assert.equal(isRegionId(id), false, String(id));
    assert.equal(isPageRegionId(id), false, String(id));
  }
});

test('a picker selection with a GNIS community can be saved', () => {
  const mazama = {
    id: 'place:gnis:01522828',
    type: 'place',
    name: 'Mazama',
    state: 'WA',
    countyId: 'county:53047',
  };
  assert.equal(validate([mazama]), true);
  assert.match(
    String(validate([{ ...mazama, id: 'zip:98833' }])),
    /Invalid region/,
  );
});

test("a GNIS community's landing page searches its area", () => {
  const params = new URLSearchParams(
    landingBaseParams({
      search: { queryType: 'taxonomy', query: 'BD' },
      topicName: 'Food',
      regionId: 'place:gnis:01522828',
      location: 'Mazama, WA',
      searchEngine: 'classic',
    }),
  );
  assert.equal(params.get('region'), 'place:gnis:01522828');
});

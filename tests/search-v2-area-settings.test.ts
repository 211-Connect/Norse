import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  addAreaSettings,
  areaSettingsOf,
} from '../src/app/(app)/features/search/utils/area-settings';
import { resolveV2HostTenant } from '../src/app/(app)/features/search/v2/v2-host-tenant';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';

const settings = { radiusMatch: 'serving', unlocatedInAreaSearch: 'all' };
const get = (url: string, key: string) => new URL(url).searchParams.get(key);

test('an area search carries the tenant settings on /v2/search', () => {
  const page = new URLSearchParams('region=county:53033&query=food');
  const url = buildV2Url('http://api', page, 't1', settings);
  assert.equal(get(url, 'radius_match'), 'serving');
  assert.equal(get(url, 'unlocated'), 'all');
});

test('a search without region sends no area settings (not an area search)', () => {
  const page = new URLSearchParams('query=food&coords=47.6,-122.3');
  const url = buildV2Url('http://api', page, 't1', settings);
  assert.equal(get(url, 'radius_match'), null);
  assert.equal(get(url, 'unlocated'), null);
});

test('a value the page URL already has wins over the tenant setting', () => {
  const page = new URLSearchParams(
    'region=state:WA&radius_match=located&unlocated=none',
  );
  const url = buildV2Url('http://api', page, 't1', settings);
  assert.equal(get(url, 'radius_match'), 'located');
  assert.equal(get(url, 'unlocated'), 'none');
});

test('failed or missing settings send nothing, so Norse-API applies its own default', () => {
  const page = new URLSearchParams('region=state:WA');
  for (const bad of [
    undefined,
    null,
    {},
    { radiusMatch: 'bogus', unlocatedInAreaSearch: 42 },
  ]) {
    const url = buildV2Url('http://api', page, 't1', bad);
    assert.equal(get(url, 'radius_match'), null);
    assert.equal(get(url, 'unlocated'), null);
    assert.equal(get(url, 'region'), 'state:WA');
  }
  const out = new URLSearchParams('region=state:WA');
  addAreaSettings(out, { radiusMatch: 'located' });
  assert.equal(out.get('radius_match'), 'located');
  assert.equal(out.has('unlocated'), false);
});

test('the host-tenant check hands the tenant settings to the route; a config with none stays ok', async () => {
  const base = {
    tenantId: 'T',
    featureFlags: { enableV2Api: true },
    i18n: { locales: ['en'] },
  };
  const deps = (search?: object) => ({
    getConfig: async () => ({ ...base, search }),
    isValidLocale: () => true,
  });
  const withSearch = await resolveV2HostTenant('en', deps(settings));
  assert.ok(withSearch.ok && withSearch.search?.radiusMatch === 'serving');
  const without = await resolveV2HostTenant('en', deps());
  assert.ok(without.ok && without.search === undefined);
});

test('v2 reads radius match and unlocated; the page uses the shared v1 helper', () => {
  assert.deepEqual(areaSettingsOf(settings), {
    radiusMatch: 'serving',
    unlocated: 'all',
  });
  const page = readFileSync(
    'src/app/(app)/[locale]/(rest)/search/page.tsx',
    'utf8',
  );
  assert.match(page, /withAreaSettings\(/);
  assert.doesNotMatch(page, /radiusMatch: appConfig\.search\.radiusMatch/);
});

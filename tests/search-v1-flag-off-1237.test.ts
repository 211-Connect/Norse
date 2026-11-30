import assert from 'node:assert/strict';
import { test } from 'node:test';

import { areaSettingsForQuery } from '../src/app/(app)/features/search/utils/area-settings';
import { usesV2Results } from '../src/app/(app)/features/search/utils/uses-v2-results';

test('area settings, v2 off: raw Payload values go through, unknown ones too (as development)', () => {
  assert.deepEqual(
    areaSettingsForQuery(
      { areaMatch: 'bogus', unlocatedInAreaSearch: 'weird' },
      false,
    ),
    { areaMatch: 'bogus', unlocated: 'weird' },
  );
  assert.deepEqual(areaSettingsForQuery(undefined, false), {
    areaMatch: undefined,
    unlocated: undefined,
  });
});

test('area settings, v2 on: unknown values are dropped', () => {
  assert.deepEqual(
    areaSettingsForQuery(
      { areaMatch: 'bogus', unlocatedInAreaSearch: 'weird' },
      true,
    ),
    {},
  );
});

test('results list: the v2 list (and demo vocabulary) is reached only with the switch on', async () => {
  assert.equal(usesV2Results({ featureFlags: { enableV2Api: false } }), false);
  assert.equal(usesV2Results({ featureFlags: {} }), false);
  assert.equal(usesV2Results(undefined), false);
  assert.equal(usesV2Results({ featureFlags: { enableV2Api: true } }), true);
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(
    'src/app/(app)/features/search/components/render-results.tsx',
    'utf8',
  );
  assert.doesNotMatch(src, /sune-demo/);
  assert.match(src, /dynamic\(\(\) =>\s*import\('\.\/render-results-v2'\)/);
});

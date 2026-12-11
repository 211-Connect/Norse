import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = readFileSync(
  'src/app/(app)/[locale]/(rest)/search/page.tsx',
  'utf8',
);
const metadata = source.slice(source.indexOf('export const generateMetadata'));
const canonical = metadata.slice(0, metadata.indexOf('export default'));

test('v2 /search canonical reuses the landing origin and the intent serializer', () => {
  assert.match(canonical, /alternates:\s*\{\s*canonical/);
  assert.match(canonical, /landingOrigin\(appConfig\)/);
  assert.match(canonical, /serializeSearchUrl\(/);
});

test('canonical is set only under v2, for indexable tenants, on taxonomy searches', () => {
  assert.match(canonical, /isV2Enabled\(appConfig\)/);
  assert.match(canonical, /appConfig\.noindex/);
  assert.match(canonical, /intent\.taxonomy/);
});

test('canonical never carries query_label, coords, distance or page', () => {
  const build = canonical.slice(canonical.indexOf('searchIntent('));
  const call = build.slice(0, build.indexOf('})') + 2);
  for (const key of ['queryLabel', 'coords', 'distance', 'filters', 'sort']) {
    assert.doesNotMatch(call, new RegExp(`\\b${key}:`));
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';

const { buildSearchUrl } =
  await import('../src/app/(app)/features/search/utils/buildSearchUrl');

const picked = {
  query: 'Northwest Harvest',
  organizationId: '9152452b-4df5-5d35-aa80-29f8294e9cf9',
  location: 'Spokane',
  coordinates: [-117.426, 47.658],
  searchEngine: 'hybrid' as const,
};

test('a v2 search URL keeps the picked agency with the new location', () => {
  const params = new URL(buildSearchUrl(picked), 'https://x.test').searchParams;
  assert.equal(params.get('organization_id'), picked.organizationId);
  assert.equal(params.get('location'), 'Spokane');
});

test('a v2 search URL has no agency when none is picked', () => {
  const params = new URL(
    buildSearchUrl({ ...picked, organizationId: '' }),
    'https://x.test',
  ).searchParams;
  assert.equal(params.get('organization_id'), null);
});

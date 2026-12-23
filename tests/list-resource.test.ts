// Favorites lists reach the browser without the parts they never show: a list of statewide services was
// several MB of map outlines, which mn.gov answered with a 502 (ISS-3181).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { favoriteToResult } from '../src/app/(app)/features/favorites/utils/favorite-result-transformers';
import {
  toListFavorite,
  toListResource,
  toPrintPreview,
} from '../src/app/(app)/shared/utils/listResource';
import {
  favoriteListToPrintableDirectory,
  previewResourceToItemData,
} from '../src/app/(app)/shared/utils/printable-directory-transformers';
import type { TransformedResourceOpenApiDto } from '../src/lib/api/generated/data-contracts';
import type { Resource } from '../src/types/resource';

const statewide = {
  type: 'MultiPolygon',
  coordinates: [
    [Array.from({ length: 2000 }, (_, i) => [-93 - i / 1e4, 44.123456])],
  ],
};

const favorite = {
  _id: 'mongo-id',
  serviceAtLocationId: 'sal-id',
  displayName: 'Veterans Services',
  displayPhoneNumber: '6515550100',
  email: 'help@example.org',
  website: 'https://example.org',
  location: { type: 'Point', coordinates: [-93.1, 44.9] },
  serviceArea: statewide,
  facetsEn: [{ code: 'x', taxonomyName: 'Specialization', termName: 'Vets' }],
  translation: {
    locale: 'en',
    displayName: 'Veterans Services',
    serviceDescription: 'Helps veterans.',
    hours: 'Mon-Fri',
    fees: 'None',
    eligibilities: 'Veterans',
    taxonomies: [{ code: 'FT-1000.9000', name: 'Veteran Benefits' }],
    facets: [{ code: 'x', taxonomyName: 'Specialization', termName: 'Vets' }],
    attributeValues: { waiver: 'yes' },
  },
} as unknown as TransformedResourceOpenApiDto;

test('a favorite is sent without what a list never shows', () => {
  const sent = toListFavorite(favorite);

  assert.ok(!('serviceArea' in sent));
  assert.ok(!('facetsEn' in sent));
  assert.ok(!('facets' in sent.translation!));
  assert.ok(JSON.stringify(favorite).length > 30_000);
  assert.ok(JSON.stringify(sent).length < 1_000);
  // The API response itself is left as it was.
  assert.equal(favorite.serviceArea, statewide);
});

test('the card and the PDF are the same with what is sent', () => {
  const sent = toListFavorite(favorite);

  assert.deepEqual(
    favoriteToResult(sent, 'en'),
    favoriteToResult(favorite, 'en'),
  );
  assert.deepEqual(
    favoriteListToPrintableDirectory({ name: 'List', favorites: [sent] }),
    favoriteListToPrintableDirectory({ name: 'List', favorites: [favorite] }),
  );
});

test('a favorite without a translation is kept', () => {
  const sent = toListFavorite({ _id: 'a', displayName: 'A' });
  assert.deepEqual(sent, { _id: 'a', displayName: 'A' });
});

test('a local favorite is sent without its service area', () => {
  const resource = { id: 'a', name: 'A', serviceArea: statewide };
  assert.deepEqual(toListResource(resource as unknown as Resource), {
    id: 'a',
    name: 'A',
  });
});

test('a directory or guide preview is sent with only what its PDF prints', () => {
  const entry = { id: 'a', resource: favorite } as never;
  const preview = {
    name: 'Guide',
    sections: [{ id: 's', heading: 'Food', resources: [entry] }],
  };
  const sent = toPrintPreview(preview);
  const [section] = sent.sections;

  assert.equal(sent.name, 'Guide');
  assert.equal(section.heading, 'Food');
  assert.ok(JSON.stringify(sent).length < 1_000);
  assert.deepEqual(
    previewResourceToItemData(section.resources[0]),
    previewResourceToItemData(entry),
  );
  // Not printed yet, but the PDF has a place for it.
  assert.equal(
    section.resources[0].resource.translation?.eligibilities,
    'Veterans',
  );
});

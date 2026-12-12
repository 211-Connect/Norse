import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { rewriteSearchUrl } from '../src/app/(app)/features/search/intent';
import {
  navigateToPlaceRegion,
  shouldResolvePlaceRegion,
} from '../src/app/(app)/features/search/utils/navigateToSearchWithCoords';
import { isDegradedGeocode } from '../src/app/(app)/shared/utils/isDegradedGeocode';

const seattleHit = {
  type: 'coordinates' as const,
  address: 'Seattle, Washington, United States',
  coordinates: [-122.330286, 47.603243],
  place_type: ['place'],
  region_id: 'place:5363000',
};

describe('isDegradedGeocode: a Region-bearing hit with no region_id is not cached', () => {
  test('place, district, region and postcode hits with null region_id are degraded', () => {
    for (const type of ['place', 'district', 'region', 'postcode']) {
      assert.equal(
        isDegradedGeocode([
          { ...seattleHit, place_type: [type], region_id: null },
        ]),
        true,
        type,
      );
    }
  });

  test('address and poi hits with null region_id are a real answer', () => {
    for (const type of ['address', 'poi']) {
      assert.equal(
        isDegradedGeocode([
          { ...seattleHit, place_type: [type], region_id: null },
        ]),
        false,
        type,
      );
    }
  });

  test('a hit with a region_id, a missing region_id (OpenCage) or no hits is cached', () => {
    assert.equal(isDegradedGeocode([seattleHit]), false);
    const { region_id: _omit, ...openCage } = seattleHit;
    assert.equal(isDegradedGeocode([openCage]), false);
    assert.equal(isDegradedGeocode([]), false);
  });
});

describe('Within N miles survives a reload', () => {
  const base = {
    location: 'Seattle, Washington, United States',
    coordinates: [-122.330286, 47.603243],
  };

  test('a URL with a distance is not turned into a region redirect', () => {
    assert.equal(shouldResolvePlaceRegion({ ...base, distance: '10' }), false);
  });

  test('a URL without a distance, or with a region, keeps its earlier behavior', () => {
    assert.equal(shouldResolvePlaceRegion(base), true);
    assert.equal(
      shouldResolvePlaceRegion({ ...base, region: 'place:5363000' }),
      false,
    );
    assert.equal(shouldResolvePlaceRegion({ location: base.location }), false);
  });

  test('navigateToPlaceRegion with a distance returns without a geocode or redirect', async () => {
    assert.equal(
      await navigateToPlaceRegion(
        'en',
        'tenant',
        { ...base, distance: '10' },
        {},
      ),
      undefined,
    );
  });
});

describe('a picked or typed city is searched as its outline, not a point', () => {
  test('the redirect for a place hit writes region=place:..., and no distance', () => {
    const url = rewriteSearchUrl(
      {
        query: 'housing',
        location: 'Seattle',
        coords: '-122.330286,47.603243',
      },
      (intent) => ({
        ...intent,
        region: { stated: true, value: seattleHit.region_id },
        distance: { stated: false },
      }),
      { newSearch: false, basePath: '/en' },
    );
    const params = new URLSearchParams(url.split('?')[1]);
    assert.equal(params.get('region'), 'place:5363000');
    assert.equal(params.has('distance'), false);
  });
});

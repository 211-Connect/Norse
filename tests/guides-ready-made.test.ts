import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildAreaLookup,
  readyMadeAreas,
  readyMadeFor,
  visitorAreaId,
} from '../src/app/(app)/features/guides/lib/ready-made';
import type {
  GuideArea,
  GuidesData,
} from '../src/app/(app)/features/guides/lib/types';

const pierce: GuideArea = {
  id: 'county:53053',
  type: 'county',
  name: 'Pierce County, WA',
  state: 'WA',
};
const king: GuideArea = {
  id: 'county:53033',
  type: 'county',
  name: 'King County, WA',
  state: 'WA',
};
const tacoma: GuideArea = {
  id: 'place:5370000',
  type: 'place',
  name: 'Tacoma',
  state: 'WA',
  countyId: 'county:53053',
};
const washington: GuideArea = {
  id: 'state:WA',
  type: 'state',
  name: 'Washington',
  state: 'WA',
};

const stateRegions = [
  {
    id: 'county:53053',
    type: 'county',
    name: 'Pierce County, WA',
    state: 'WA',
  },
  {
    id: 'county:53077',
    type: 'county',
    name: 'Yakima County, WA',
    state: 'WA',
  },
  {
    id: 'place:5370000',
    type: 'place',
    name: 'Tacoma',
    state: 'WA',
    county_id: 'county:53053',
  },
  {
    id: 'place:5357745',
    type: 'place',
    name: 'Puyallup',
    state: 'WA',
    county_id: 'county:53053',
  },
  {
    id: 'place:5380010',
    type: 'place',
    name: 'Yakima',
    state: 'WA',
    county_id: 'county:53077',
  },
] as const;

test('area lookup: a city falls back to its county, else the state', () => {
  const withState = buildAreaLookup([washington, pierce, tacoma], stateRegions);
  assert.equal(withState.byId['place:5357745'], 'county:53053');
  assert.equal(withState.byId['place:5380010'], 'state:WA');
  assert.equal(withState.byId['county:53077'], 'state:WA');
  // Listed areas are not repeated by id; their names still resolve.
  assert.equal(withState.byId['place:5370000'], undefined);
  assert.equal(withState.byName['WA|place|tacoma'], 'place:5370000');
  assert.equal(withState.byName['WA|county|pierce county'], 'county:53053');

  const noState = buildAreaLookup([pierce], stateRegions);
  assert.equal(noState.byId['place:5380010'], undefined);
  assert.equal(noState.byName['WA|place|yakima'], undefined);
});

test('area lookup: a name two regions share with different answers is dropped', () => {
  const lookup = buildAreaLookup(
    [pierce],
    [
      ...stateRegions,
      // Another "Puyallup" elsewhere in the state, with no listed area.
      { id: 'place:5399999', type: 'place', name: 'Puyallup', state: 'WA' },
    ],
  );
  assert.equal(lookup.byName['WA|place|puyallup'], 'county:53053');

  const clash = buildAreaLookup(
    [washington, pierce],
    [
      ...stateRegions,
      { id: 'place:5399999', type: 'place', name: 'Puyallup', state: 'WA' },
    ],
  );
  assert.equal(clash.byName['WA|place|puyallup'], undefined);
});

test('visitor area: picked area, then region id lookup, then saved names', () => {
  const areas = [washington, pierce, tacoma];
  const lookup = buildAreaLookup(areas, stateRegions);

  assert.equal(
    visitorAreaId({ regionId: 'place:5370000' }, areas, null),
    'place:5370000',
  );
  assert.equal(visitorAreaId({ regionId: 'place:5357745' }, areas, null), null);
  assert.equal(
    visitorAreaId({ regionId: 'place:5357745' }, areas, lookup),
    'county:53053',
  );
  // An address search: names only, accents and case ignored.
  assert.equal(
    visitorAreaId(
      { place: 'PUYALLUP', district: 'Pierce County', region: 'Washington' },
      areas,
      lookup,
    ),
    'county:53053',
  );
  assert.equal(
    visitorAreaId(
      { place: 'Nowhere', district: 'Pierce County', region: 'Washington' },
      areas,
      lookup,
    ),
    'county:53053',
  );
  // Names need the state.
  assert.equal(visitorAreaId({ place: 'Tacoma' }, areas, lookup), null);
  // A lookup answer no longer listed is ignored.
  assert.equal(
    visitorAreaId({ regionId: 'place:5357745' }, [washington, tacoma], lookup),
    null,
  );
});

const data: GuidesData = {
  guides: [
    {
      id: 3,
      name: 'Food help',
      description: '',
      image: null,
      showOnHome: true,
      slug: 'guide',
      aliases: [],
      sections: [],
    },
    {
      id: 5,
      name: 'Older adults',
      description: '',
      image: null,
      showOnHome: true,
      slug: 'guide',
      aliases: [],
      sections: [],
    },
  ],
  areas: [washington, king, pierce, tacoma],
};

test('ready-made areas: published guides, listed areas, with places, in order', () => {
  const ready = readyMadeAreas(
    {
      checkedAt: '2026-12-15T04:00:00.000Z',
      locale: 'en',
      items: [
        { guideId: 5, areaId: 'county:53053', places: 12 },
        { guideId: 3, areaId: 'county:53053', places: 40 },
        { guideId: 3, areaId: 'place:5370000', places: 0 },
        // Unpublished since the check, and an area no longer listed.
        { guideId: 9, areaId: 'county:53033', places: 7 },
        { guideId: 3, areaId: 'county:53061', places: 7 },
        { guideId: 3, areaId: 'county:53033', places: 2 },
      ],
    },
    data,
  );
  assert.deepEqual(
    ready.map(({ area, guideIds }) => [area.id, guideIds]),
    [
      ['county:53033', [3]],
      ['county:53053', [3, 5]],
    ],
  );
  assert.deepEqual(readyMadeAreas(null, data), []);

  // A listed city without its own falls back to its county's.
  assert.equal(
    readyMadeFor(ready, data.areas, 'place:5370000')?.area.id,
    'county:53053',
  );
  assert.equal(readyMadeFor(ready, data.areas, 'state:WA'), null);
  assert.equal(readyMadeFor(ready, data.areas, null), null);
});

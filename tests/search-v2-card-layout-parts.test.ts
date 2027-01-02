import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { compactCardParts } from '../src/app/(app)/features/search/utils/compact-card-parts';

const layout = (...ids: string[]) =>
  ids.map((componentId) => ({ componentId })) as Parameters<
    typeof compactCardParts
  >[0];

const partsOf = (setting?: Parameters<typeof compactCardParts>[0]) => {
  const { closed, opened } = compactCardParts(setting);
  return { closed: closed.map((item) => item.componentId), opened };
};

const FIELDS_AFTER_NAMES = [
  'description',
  'eligibility',
  'hours',
  'address',
  'phone',
  'website',
  'applicationProcess',
  'categories',
];
const NAMES = ['badges', 'resourceName', 'serviceName'];

test('the closed card shows what the setting shows, in the order of the setting', () => {
  assert.deepEqual(
    partsOf(
      layout(
        ...NAMES,
        'phone',
        'hours',
        'description',
        'categories',
        'address',
        'actionButtons',
      ),
    ),
    {
      closed: [
        ...NAMES,
        'phone',
        'hours',
        'description',
        'categories',
        'address',
      ],
      opened: ['eligibility', 'website', 'applicationProcess'],
    },
  );
  assert.deepEqual(
    partsOf(
      layout(
        ...NAMES,
        'website',
        'eligibility',
        'description',
        'actionButtons',
      ),
    ),
    {
      closed: [...NAMES, 'website', 'eligibility', 'description'],
      opened: ['hours', 'address', 'phone', 'applicationProcess', 'categories'],
    },
  );
});

test('a setting that shows every field leaves nothing for More info', () => {
  assert.deepEqual(partsOf(layout(...NAMES, ...FIELDS_AFTER_NAMES)).opened, []);
});

test('no layout setting gives description, eligibility, hours', () => {
  assert.deepEqual(partsOf(undefined), {
    closed: [...NAMES, 'description', 'eligibility', 'hours'],
    opened: ['address', 'phone', 'website', 'applicationProcess', 'categories'],
  });
});

test('buildAppConfig leaves the card layout unset without a custom one', () => {
  const src = readFileSync(
    'src/app/(app)/shared/utils/buildAppConfig.ts',
    'utf8',
  );
  assert.match(
    src,
    /useCustomCardLayout\s*\?\s*applyCardLayoutCustomAttributeFallback\([^)]*\)\s*:\s*undefined,/,
  );
});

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

test('two layout settings give two orders, each without its left-out parts', () => {
  assert.deepEqual(
    partsOf(
      layout(
        'phone',
        'hours',
        'description',
        'categories',
        'address',
        'actionButtons',
      ),
    ),
    {
      closed: ['hours', 'description'],
      opened: ['eligibility', 'phone', 'categories', 'address'],
    },
  );
  assert.deepEqual(
    partsOf(
      layout(
        'eligibility',
        'website',
        'description',
        'applicationProcess',
        'actionButtons',
      ),
    ),
    {
      closed: ['eligibility', 'description'],
      opened: ['hours', 'website', 'applicationProcess'],
    },
  );
});

test('eligibility and hours the setting leaves out open first under More info', () => {
  assert.deepEqual(
    partsOf(
      layout('serviceName', 'description', 'address', 'phone', 'actionButtons'),
    ),
    {
      closed: ['serviceName', 'description'],
      opened: ['eligibility', 'hours', 'address', 'phone'],
    },
  );
});

test('no layout setting gives description, eligibility, hours', () => {
  assert.deepEqual(partsOf(undefined), {
    closed: [
      'badges',
      'resourceName',
      'serviceName',
      'description',
      'eligibility',
      'hours',
    ],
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

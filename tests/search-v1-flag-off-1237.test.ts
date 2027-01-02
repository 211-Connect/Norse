import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DialButton } from '../src/app/(app)/features/search/components/dial-button';
import { NoResultsCall } from '../src/app/(app)/features/search/components/no-results-call';
import { isV2Enabled as usesV2Results } from '../src/app/(app)/features/search/v2/enabled';
import { LocalizedLink } from '../src/app/(app)/shared/components/LocalizedLink';

type El = { type: unknown; props: Record<string, unknown> };

test('no-results call link, v2 off: LocalizedLink with a dialable number', () => {
  const el = NoResultsCall({
    number: '(206) 555-0100 x5',
    v2: false,
    children: 'x',
  }) as unknown as El;
  assert.equal(el.type, LocalizedLink);
  assert.equal(el.props.href, 'tel:+12065550100,5');
});

test('no-results call link, v2 on: the dial link', () => {
  const el = NoResultsCall({
    number: '206-555-0100',
    v2: true,
    children: 'x',
  }) as unknown as El;
  assert.equal(el.type, DialButton);
  assert.equal(el.props.number, '206-555-0100');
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

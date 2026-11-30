import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (f: string) =>
  readFileSync(`src/app/(app)/features/search/components/${f}`, 'utf8');

test('results-section: Print and Share are rendered, with no v2 condition', () => {
  const s = read('results-section.tsx');
  assert.match(s, /<DirectoryPrintControl/);
  assert.match(s, /<ShareButton title=\{shareTitle\} body=\{shareBody\} \/>/);
  const before = s.slice(0, s.indexOf('<ShareButton'));
  assert.doesNotMatch(before.slice(-300), /isV2|useIsV2/);
});

test('action-buttons: v1 keeps the ReferralButton + tel: Call link; only v2 drops it', () => {
  const s = read('search-card-components/action-buttons.tsx');
  assert.doesNotMatch(s, /noDial/);
  assert.match(s, /getPhoneHref\(result\.phone\)/);
  assert.match(s, /referralType="call_referral"/);
});

test('the info-block phone dials in v1 and v2', () => {
  const s = read('search-card-components/phone.tsx');
  assert.match(s, /getPhoneHref\(result\.phone\)/);
});

import { v2Results } from '../src/app/(app)/features/search/v2/v2-results';

test('v2 page: Print gets the ids of the v2 cards the page shows', () => {
  const data = {
    search: {
      hits: {
        total: 2,
        hits: [
          { _id: 'a', _source: { service_at_location_id: 'sal-a', name: 'A' } },
          { _id: 'b', _source: { service_at_location_id: 'sal-b', name: 'B' } },
        ],
      },
    },
  } as never;
  const { results } = v2Results(data, [])!;
  const ids = results.map((r) => r.id || r._id).filter(Boolean);
  assert.deepEqual(ids, ['sal-a', 'sal-b']);
});

test('v2 page uses the one v1 results-section (no second print/share copy)', () => {
  const s = readFileSync(
    'src/app/(app)/features/search/components/v2-results-bridge.tsx',
    'utf8',
  );
  assert.doesNotMatch(s, /DirectoryPrintControl|ShareButton/);
});

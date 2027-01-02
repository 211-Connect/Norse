import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  NEED_TIER1_NAMES,
  withShortAreaName,
} from '../src/app/(app)/features/search/v2/need-tier1-names';
import { needLabelsOf } from '../src/app/(app)/features/search/v2/v2-results';
import type { V2Response } from '../src/app/(app)/features/search/v2/v2-contract';

// Mirror test: the API's own contract fixtures (Norse-API
// switch-day-answer.*.json, copied as is) go through the reader.
const fixture = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(
        `./fixtures/api-switch-day/switch-day-answer.${name}.json`,
        import.meta.url,
      ),
      'utf8',
    ),
  ) as V2Response;

for (const name of ['default', 'debug-partial']) {
  test(`reader names every non-tier-1 code in need_names of the ${name} fixture`, () => {
    const answer = fixture(name);
    assert.ok(answer.need_names && Object.keys(answer.need_names).length > 0);
    const labels = needLabelsOf(answer);
    for (const [code, text] of Object.entries(answer.need_names)) {
      if (NEED_TIER1_NAMES.has(code)) continue;
      assert.equal(labels.get(code), text);
    }
  });
}

test('an option label, in the page language, wins over need_names', () => {
  const answer = {
    need_names: { 'N-HOU-02': 'Keeping My Home' },
    clarification: {
      questions: [
        { options: [{ parameter: 'needs', value: 'N-HOU-02', label: 'Old' }] },
      ],
    },
  } as unknown as V2Response;
  assert.equal(needLabelsOf(answer).get('N-HOU-02'), 'Old');
});

test('need_names leaves a tier-1 code unnamed, so an area question keeps its stem', () => {
  const labels = needLabelsOf({
    need_names: { 'N-FOD': 'Food & Water' },
  } as unknown as V2Response);
  const text = 'What kind of help with Food & Water?';
  assert.equal(
    withShortAreaName(
      { id: 'area:N-FOD', kind: 'area', about: 'N-FOD', text },
      (code) => labels.get(code),
      'en',
    ),
    text,
  );
});

test('old shape without need_names still reads option labels', () => {
  const answer = {
    clarification: {
      questions: [
        { options: [{ parameter: 'needs', value: 'N-HOU-02', label: 'Old' }] },
      ],
    },
  } as unknown as V2Response;
  assert.equal(needLabelsOf(answer).get('N-HOU-02'), 'Old');
});

test('local tier-1 list stays the fallback for a code the API did not name', () => {
  assert.equal(NEED_TIER1_NAMES.get('N-HOU'), 'Housing');
});

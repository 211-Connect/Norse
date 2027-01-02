import assert from 'node:assert/strict';
import test from 'node:test';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { EligibilityComponent } from '../src/app/(app)/features/resource/components/resource-components/eligibility';
import type { ResultType } from '../src/app/(app)/shared/store/results';

const eligibilityOfCard = (id: string) =>
  createElement(EligibilityComponent, {
    key: id,
    resource: { _id: id, eligibility: 'Adults over 60' } as ResultType,
  });

test('a page with two eligibility cards has no duplicate id', () => {
  const page = renderToStaticMarkup(
    createElement(
      'div',
      null,
      eligibilityOfCard('first'),
      eligibilityOfCard('second'),
    ),
  );
  assert.equal(page.match(/Adults over 60/g)?.length, 2);
  const ids = [...page.matchAll(/\sid="([^"]*)"/g)].map((match) => match[1]);
  assert.deepEqual(ids, [...new Set(ids)]);
});

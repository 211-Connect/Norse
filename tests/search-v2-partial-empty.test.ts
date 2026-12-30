import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { NoResultsCard } from '../src/app/(app)/features/search/components/no-results-card';
import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';

type Props = NonNullable<Parameters<typeof NoResultsCard>[0]>;

const draw = (listIncomplete: boolean) =>
  renderToStaticMarkup(
    createElement(
      appConfigContext.Provider,
      {
        value: {
          featureFlags: { enableV2Api: true },
          contact: { number: '211' },
          search: {},
        } as never,
      },
      createElement<Props>(NoResultsCard, { listIncomplete }),
    ),
  );

test('an incomplete empty list keeps the call button and does not say "No results"', () => {
  const html = draw(true);
  assert.match(html, /tel:211/);
  assert.doesNotMatch(html, /no-results-card|no_results/);
});

test('the result list tells the card when the list is incomplete', () => {
  const list = readFileSync(
    'src/app/(app)/features/search/components/render-results-v2.tsx',
    'utf8',
  );
  assert.match(list, /listIncomplete=\{isPartialAnswer\(data\)\}/);
});

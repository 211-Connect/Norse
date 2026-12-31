import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SessionProvider } from 'next-auth/react';

import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';
import { newestSection } from '../src/app/(app)/features/printable-directories/utils/newest-section';
import { isPinned } from '../src/app/(app)/features/search/utils/is-pinned';
import { foldText } from '../src/app/(app)/shared/lib/fold-text';
import { DescriptionComponent } from '../src/app/(app)/features/search/components/search-card-components/description';

const appConfig = {
  featureFlags: {},
  search: {},
} as never;

const result = {
  _id: 'a',
  id: 'a',
  summary: '',
  description: 'Free meals on weekdays',
} as never;

test('a card with an empty summary shows the description', () => {
  const html = renderToStaticMarkup(
    createElement(SessionProvider, {
      session: null,
      children: createElement(
        appConfigContext.Provider,
        { value: appConfig },
        createElement(DescriptionComponent, { result }),
      ),
    }),
  );
  assert.match(html, /Free meals on weekdays/);
});

test('priority 1 is pinned unless the tenant ignores pins', () => {
  const tenant = (pinnedResourcesMode?: string) =>
    ({ search: { pinnedResourcesMode } }) as never;
  assert.equal(isPinned({ priority: 1 }, tenant()), true);
  assert.equal(isPinned({ priority: 2 }, tenant()), false);
  assert.equal(isPinned({ priority: 1 }, tenant('ignore')), false);
});

test('folded text has no case, accents or outer spaces', () => {
  assert.equal(foldText('  Cañón Évora '), 'canon evora');
});

test('the newest section has the highest order, wherever it stands', () => {
  assert.equal(newestSection([{ order: 2 }, { order: 0 }])?.order, 2);
  assert.equal(newestSection([]), undefined);
});

test('of two sections with the same number, the later one is newest', () => {
  const sections = [
    { id: 'first', order: 1 },
    { id: 'second', order: 1 },
  ];
  assert.equal(newestSection(sections)?.id, 'second');
});

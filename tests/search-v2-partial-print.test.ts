import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { LoadMoreResults } from '../src/app/(app)/features/search/components/load-more-results';
import {
  LoadedPagesContext,
  NO_LOADED_PAGES,
} from '../src/app/(app)/features/search/v2/use-loaded-pages';

const draw = (failed: boolean) =>
  renderToStaticMarkup(
    createElement(
      LoadedPagesContext.Provider,
      { value: { ...NO_LOADED_PAGES, hasMore: true, failed } },
      createElement(LoadMoreResults),
    ),
  );
const printed = (html: string, tag: string) =>
  !html.match(new RegExp(`<${tag}[^>]*>`))![0].includes('print:hidden');

test('a printed list that did not load whole says so, without the button', () => {
  const html = draw(true);
  assert.ok(printed(html, 'div'), 'the line is not printed');
  assert.ok(printed(html, 'p'), 'the line is not printed');
  assert.equal(printed(html, 'button'), false, 'the button is printed');
});

test('a printed list with nothing wrong has no Load more block', () => {
  assert.equal(printed(draw(false), 'div'), false);
});

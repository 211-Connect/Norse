import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { V2ErrorCard } from '../src/app/(app)/features/search/components/v2-error-card';
import {
  isV2QueryTooLong,
  V2_MAX_QUERY_LENGTH,
} from '../src/app/(app)/features/search/v2/query-length';
import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next/font/google') {
      return {
        url: 'data:text/javascript,export const Open_Sans = () => ({ className: "", variable: "" })',
        shortCircuit: true,
      };
    }
    if (specifier === './search-bar') {
      return {
        url: 'data:text/javascript,export const useSearchBarOptions = () => ({ options: [], isLoading: false, groupsWithMore: [] })',
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});

const config = { contact: { number: '211' }, featureFlags: {}, search: {} };
const render = (child: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(
    createElement(appConfigContext.Provider, { value: config as never }, child),
  );
const needBox = async (value: string) => {
  const { NeedBox } =
    await import('../src/app/(app)/shared/components/search/need-box');
  return render(
    createElement(NeedBox, {
      inputId: 'need',
      value,
      options: [],
      onChange: () => undefined,
    } as never),
  );
};
const long = (length: number) =>
  new URLSearchParams({ query: 'a'.repeat(length) });

test('limit: the Norse-API limit of 500 UTF-16 units, on the query that is sent', () => {
  assert.equal(V2_MAX_QUERY_LENGTH, 500);
  assert.equal(isV2QueryTooLong(long(500)), false);
  assert.equal(isV2QueryTooLong(long(501)), true);
  assert.equal(
    isV2QueryTooLong(new URLSearchParams({ query: '🍞'.repeat(251) })),
    true,
  );
  assert.equal(
    isV2QueryTooLong(
      new URLSearchParams({
        query: 'BD-1800,'.repeat(80),
        query_type: 'taxonomy',
      }),
    ),
    false,
  );
});

test('error card: a too long search asks to shorten it and offers no retry', () => {
  const html = render(
    createElement(V2ErrorCard, {
      onRetry: () => undefined,
      busy: false,
      tooLong: true,
    }),
  );
  assert.match(html, /Please shorten your search to 500 characters\./);
  assert.doesNotMatch(html, /v2-search-retry|could not load/);
  assert.match(html, /v2-error-call/);
});

test('error card: any other failure keeps the retry', () => {
  const html = render(
    createElement(V2ErrorCard, { onRetry: () => undefined, busy: false }),
  );
  assert.match(html, /We could not load your results\./);
  assert.match(html, /v2-search-retry/);
  assert.doesNotMatch(html, /shorten/);
});

test('need box: typing stops at the limit and says why', async () => {
  const atLimit = await needBox('a'.repeat(500));
  assert.match(atLimit, /maxLength="500"/i);
  assert.match(atLimit, /You reached the limit of 500 characters\./);
  assert.match(
    await needBox('a'.repeat(501)),
    /Please shorten your search to 500 characters\./,
  );
  const under = await needBox('a'.repeat(499));
  assert.match(under, /maxLength="500"/i);
  assert.doesNotMatch(under, /shorten|reached the limit/);
});

test('wiring: the results box has the limit and the results error knows the URL', () => {
  const inline = readFileSync(
    'src/app/(app)/shared/components/search/search-inline-box.tsx',
    'utf8',
  );
  assert.match(inline, /maxLength=\{V2_MAX_QUERY_LENGTH\}/);
  assert.match(inline, /<QueryLengthNote value=\{searchTerm\} \/>/);
  const results = readFileSync(
    'src/app/(app)/features/search/components/render-results-v2.tsx',
    'utf8',
  );
  assert.match(results, /tooLong=\{isV2QueryTooLong\(params\)\}/);
});

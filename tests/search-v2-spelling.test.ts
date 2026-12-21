import assert from 'node:assert/strict';
import test from 'node:test';

import i18next from 'i18next';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { SpellingLine } from '../src/app/(app)/features/search/components/spelling-line';
import {
  isV2Body,
  nextV2Params,
} from '../src/app/(app)/features/search/v2/v2-contract';
import { buildPinsUrl } from '../src/app/(app)/features/search/v2/v2-pins';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';
import apiAnswer from './search-v2-spelling.response.json';

test('"search for the typed words" sends autocorrect=off on the list and the pins', () => {
  const page = new URLSearchParams('query=homless&autocorrect=off');
  for (const build of [buildV2Url, buildPinsUrl]) {
    assert.equal(
      new URL(build('http://api', page, 't', {})).searchParams.get(
        'autocorrect',
      ),
      'off',
    );
  }
  assert.match(v2CallString(page), /autocorrect=off/);
});

test('any other autocorrect value is not sent', () => {
  const page = new URLSearchParams('query=homless&autocorrect=yes');
  const url = new URL(buildV2Url('http://api', page, 't', {}));
  assert.equal(url.searchParams.get('autocorrect'), null);
});

test('a new query corrects spelling again', () => {
  const page = new URLSearchParams('query=homless&autocorrect=off');
  assert.equal(
    nextV2Params(page, { query: 'fod bank' }).get('autocorrect'),
    null,
  );
});

test("the API's answer to a typo reaches the line with its corrected word", async () => {
  const body: unknown = apiAnswer;
  assert.ok(isV2Body(body));
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ lng: 'en', resources: {} });
  const line = renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(SpellingLine, {
        corrected: body.corrected_query ?? '',
        typed: 'homless',
        onChange: () => {},
      }),
    ),
  );
  const text = line.split(/<[^>]+>/).join('');
  assert.match(text, /Showing results for homeless/);
  assert.match(text, /Search instead for homless/);
});

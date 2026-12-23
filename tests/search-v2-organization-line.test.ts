import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { OrganizationLineView } from '../src/app/(app)/features/search/components/organization-line';
import { nextV2Params } from '../src/app/(app)/features/search/v2/v2-contract';
import { organizationLine } from '../src/app/(app)/features/search/v2/v2-organization-line';
import { pinsCallString } from '../src/app/(app)/features/search/v2/v2-pins';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';

const body = (
  query: string | null,
  organizations: (string | undefined)[],
  extra: Record<string, unknown> = {},
  needs: { value: string; source: string }[] = [],
) =>
  ({
    model_version: 'm1',
    intent: { query, needs },
    search: {
      hits: {
        hits: organizations.map((name, i) => ({
          _id: String(i),
          _source: { organization: { name } },
        })),
      },
    },
    ...extra,
  }) as never;

const none = new URLSearchParams();

test('typed words in an organization name offer that organization', () => {
  assert.deepEqual(
    organizationLine(
      body('salvation army', ['Food Bank', 'The Salvation Army - Yakima']),
      none,
    ),
    { kind: 'offer', name: 'Salvation Army' },
  );
});

test('the words must be together, in order and whole', () => {
  for (const name of [
    'Army Salvation Fund',
    'Salvation and Army Aid',
    'Salvation Armyworks',
  ]) {
    assert.equal(
      organizationLine(body('salvation army', [name]), none),
      null,
      name,
    );
  }
});

test('punctuation between the words does not matter', () => {
  assert.deepEqual(
    organizationLine(body('st vincent', ['St. Vincent de Paul']), none),
    { kind: 'offer', name: 'St. Vincent' },
  );
});

test('a topic search shows no line', () => {
  assert.equal(
    organizationLine(
      body('food', ['Five Loaves Food Pantry'], {}, [
        { value: 'N-FOD', source: 'inferred' },
      ]),
      none,
    ),
    null,
  );
});

test('a need the person picked keeps the line', () => {
  assert.equal(
    organizationLine(
      body('goodwill', ['Goodwill Industries'], {}, [
        { value: 'N-FOD', source: 'caller' },
      ]),
      none,
    )?.kind,
    'offer',
  );
});

test('no line when the text was not read: no model, no text, no names, no data', () => {
  for (const data of [
    body('goodwill', ['Goodwill'], { model_version: null }),
    body(null, ['Goodwill']),
    body('  ', ['Goodwill']),
    body('goodwill', [undefined]),
    null,
  ]) {
    assert.equal(organizationLine(data, none), null);
  }
});

test('the corrected spelling is matched', () => {
  assert.equal(
    organizationLine(
      body('goodwil', ['Goodwill Industries'], {
        corrected_query: 'goodwill',
      }),
      none,
    )?.name,
    'Goodwill',
  );
});

test('an organization already picked from the list gets no offer', () => {
  assert.equal(
    organizationLine(
      body('goodwill', ['Goodwill']),
      new URLSearchParams('organization_id=abc'),
    ),
    null,
  );
});

test('the choice in the address bar shows the way back, even with no results', () => {
  const params = new URLSearchParams('organization_name=Salvation+Army');
  for (const data of [body('salvation army', []), null]) {
    assert.deepEqual(organizationLine(data, params), {
      kind: 'on',
      name: 'Salvation Army',
    });
  }
});

test('the choice reaches the search and the map pins, and a new text drops it', () => {
  const params = new URLSearchParams(
    'query=salvation+army&organization_name=Salvation+Army',
  );
  assert.equal(
    new URL(buildV2Url('http://api', params, 't')).searchParams.get(
      'organization_name',
    ),
    'Salvation Army',
  );
  assert.match(pinsCallString(params), /organization_name=Salvation\+Army/);
  assert.equal(
    nextV2Params(params, { query: 'food' }).get('organization_name'),
    null,
  );
});

test('the line is one underlined link, with the sentence when on', () => {
  const html = (kind: 'offer' | 'on') =>
    renderToStaticMarkup(
      createElement(OrganizationLineView, {
        line: { kind, name: 'Salvation Army' },
        onChange: () => {},
      }),
    ).replace(/<[^>]+>/g, '|');
  assert.match(html('offer'), /Show only results for/);
  assert.doesNotMatch(html('offer'), /Showing only/);
  assert.match(html('on'), /Showing only results from.*Show all results/);
});

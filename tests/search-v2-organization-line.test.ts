import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { OrganizationLineView } from '../src/app/(app)/features/search/components/organization-line';
import { serverSortInsteadOfRelevance } from '../src/app/(app)/features/search/utils/sort-options';
import { nextV2Params } from '../src/app/(app)/features/search/v2/v2-contract';
import {
  organizationChanges,
  organizationFilterOf,
  organizationLine,
} from '../src/app/(app)/features/search/v2/v2-organization-line';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';
import { pinsCallString } from '../src/app/(app)/features/search/v2/v2-pins';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';

const named = (organization_name: string, words: string) => ({
  code: 'organization_named',
  text: 'The text names an organization. Send `organization_name` to list only its services.',
  organization_name,
  words,
});

const body = (
  query: string,
  organizations: string[],
  notices?: { code: string; text: string }[],
) =>
  ({
    model_version: 'm1',
    intent: { query, needs: [] },
    clarification: { questions: [] },
    search: {
      hits: {
        hits: organizations.map((name, i) => ({
          _id: String(i),
          _source: { organization: { name } },
        })),
      },
    },
    ...(notices && { notices }),
  }) as never;

const none = new URLSearchParams();
const salvation = named('Salvation Army', 'salvation army');

test('the API naming an organization offers it', () => {
  assert.deepEqual(
    organizationLine(
      body(
        'Salvation Army',
        ['The Salvation Army - Yakima'],
        [{ code: 'weak_match', text: 'x' }, salvation],
      ),
      none,
    ),
    { kind: 'offer', name: 'Salvation Army' },
  );
});

test('words inside organization names offer nothing without the notice', () => {
  for (const [query, organization] of [
    ['of', 'Department of Health'],
    ['County', 'Yakima County Veterans'],
    ['Food', 'Northwest Food Bank'],
  ]) {
    assert.equal(
      organizationLine(body(query, [organization]), none),
      null,
      query,
    );
  }
});

test('an emergency shows no offer, but keeps the way back', () => {
  const data = {
    ...(body('Salvation Army', [], [salvation]) as object),
    clarification: { questions: [{ id: 'emergency', type: 'emergency' }] },
  } as never;
  assert.equal(organizationLine(data, none), null);
  assert.equal(
    organizationLine(
      data,
      new URLSearchParams('organization_name=Salvation+Army'),
    )?.kind,
    'on',
  );
});

test('an organization already picked from the list gets no offer', () => {
  assert.equal(
    organizationLine(
      body('goodwill', [], [named('Goodwill', 'goodwill')]),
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

test('the choice sends the name and no text, and keeps place and filters', () => {
  const params = new URLSearchParams(
    'query=salvation+army&organization_name=Salvation+Army&needs=N-FOD&crisis=no&relevance_cutoff=loose&coords=-120,46&distance=25&filters[x]=y',
  );
  for (const call of [
    v2CallString(params),
    pinsCallString(new URLSearchParams(v2CallString(params))),
  ]) {
    const sent = new URLSearchParams(call);
    assert.equal(sent.get('organization_name'), 'Salvation Army');
    for (const key of [
      'query',
      'needs',
      'crisis',
      'relevance_cutoff',
      'tabs',
    ]) {
      assert.equal(sent.has(key), false, key);
    }
    assert.equal(sent.get('coords'), '-120,46');
    assert.equal(sent.get('filters[x]'), 'y');
  }
});

test('the typed text stays in the address and comes back with all results', () => {
  const on = new URLSearchParams(
    'query=salvation+army&organization_name=Salvation+Army',
  );
  const off = nextV2Params(on, { organization_name: null });
  assert.equal(
    new URLSearchParams(v2CallString(off)).get('query'),
    'salvation army',
  );
  assert.equal(
    nextV2Params(on, { query: 'food' }).get('organization_name'),
    null,
  );
});

test('a blank organization name is no filter and is not sent', () => {
  const params = new URLSearchParams('query=food&organization_name=%20');
  assert.equal(organizationFilterOf(params), null);
  assert.equal(new URLSearchParams(v2CallString(params)).get('query'), 'food');
  assert.equal(
    new URL(buildV2Url('http://api', params, 't')).searchParams.has(
      'organization_name',
    ),
    false,
  );
  assert.doesNotMatch(pinsCallString(params), /organization_name/);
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

test('one organization pages past row 10,000 and is shown in the order the API uses', () => {
  const call = (at: string) =>
    new URLSearchParams(
      v2CallString(
        new URLSearchParams(`query=acme&organization_name=Acme&${at}`),
      ),
    );
  assert.equal(call('page=900').get('page'), '900');
  assert.equal(serverSortInsteadOfRelevance(call('')), 'organization');
  assert.equal(
    serverSortInsteadOfRelevance(call('coords=-120,46')),
    'distance',
  );
});

test('the choice keeps the place that the typed text named', () => {
  const region = { id: 'place:5380010', name: 'Yakima', state: 'WA' };
  const data = {
    ...(body('salvation army yakima', [], [salvation]) as object),
    location_used: { source: 'query', region },
  } as never;
  const typed = new URLSearchParams(
    'query=salvation+army+yakima&coords=-122.3,47.6&location=Seattle',
  );
  const line = organizationLine(data, typed)!;
  const sent = new URLSearchParams(
    v2CallString(nextV2Params(typed, organizationChanges(line))),
  );
  assert.equal(sent.get('organization_name'), 'Salvation Army');
  assert.equal(sent.get('region'), 'place:5380010');
  assert.equal(sent.has('coords'), false);
});

test('the choice leaves the chosen place alone when the text names none', () => {
  const line = organizationLine(body('x', [], [salvation]), none)!;
  assert.deepEqual(organizationChanges(line), {
    organization_name: 'Salvation Army',
  });
  assert.deepEqual(organizationChanges({ kind: 'on', name: 'X' }), {
    organization_name: null,
  });
});

test('a danger text gets no offer, also after the person answered', () => {
  const data = {
    ...(body('salvation army i want to die', [], [salvation]) as object),
    clarification: { questions: [{ id: 'emergency', type: 'emergency' }] },
  } as never;
  assert.equal(
    organizationLine(data, new URLSearchParams('urgency=U-1')),
    null,
  );
  for (const crisis of ['yes', 'no', 'unanswered']) {
    assert.equal(
      organizationLine(
        body('x', [], [salvation]),
        new URLSearchParams({ crisis }),
      ),
      null,
      crisis,
    );
  }
  assert.equal(
    organizationLine(
      body('x', [], [salvation]),
      new URLSearchParams('urgency=U-0'),
    ),
    null,
    'an old link that holds the danger answer as urgency',
  );
});

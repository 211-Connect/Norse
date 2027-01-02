import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  DEFAULT_HOTLINES,
  EmergencyLine,
  emergencyLineHotlines,
} from '../src/app/(app)/features/search/components/emergency-line';
import { hotlinesOf } from '../src/app/(app)/features/search/v2/v2-contract';
import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';
import { hotlineHelp } from '../src/utils/emergency-hotlines';
import { searchHotlinesFor } from '../src/utils/hotlines';

const numbers = (list: { number: string }[]) => list.map((h) => h.number);

test('emergencyLineHotlines: nothing given is 911 then 988', () => {
  assert.deepEqual(emergencyLineHotlines(), DEFAULT_HOTLINES);
  assert.deepEqual(emergencyLineHotlines(undefined, []), DEFAULT_HOTLINES);
  assert.deepEqual(numbers(DEFAULT_HOTLINES), ['911', '988']);
  assert.equal(DEFAULT_HOTLINES[0].label, 'Emergency: call 911');
});

test('emergencyLineHotlines: tenant rows first in their order, then 911 and 988', () => {
  const tenant = [
    { label: 'Abuse line', number: '1-800-799-7233' },
    { label: 'Local crisis', number: '555-0100' },
  ];
  assert.deepEqual(numbers(emergencyLineHotlines(tenant)), [
    '1-800-799-7233',
    '555-0100',
    '911',
    '988',
  ]);
});

test('emergencyLineHotlines: duplicate forms of 988 and 911 are dropped, the tenant label wins', () => {
  for (const form of ['988', '9-8-8', '(988)', ' 988 ']) {
    const out = emergencyLineHotlines([
      { label: 'Our crisis line', number: form },
    ]);
    assert.equal(out.length, 2, form);
    assert.equal(out[0].label, 'Our crisis line', form);
    assert.equal(out[0].number, form.trim(), form);
    assert.equal(out[1].number, '911', form);
  }
  const dup = emergencyLineHotlines([{ label: 'Police', number: '9 1 1' }]);
  assert.deepEqual(
    dup.map((h) => h.label),
    ['Police', 'Crisis line'],
  );
});

test('emergencyLineHotlines: 1-800 numbers that repeat are one chip, a different one stays', () => {
  const out = emergencyLineHotlines(
    [{ label: 'Abuse', number: '1-800-799-7233' }],
    [
      { label: 'Same, other form', number: '800.799.7233' },
      { label: 'Other', number: '1-800-273-8255' },
    ],
  );
  assert.deepEqual(
    out.map((h) => h.label),
    ['Abuse', 'Other', 'Emergency: call 911', 'Crisis line'],
  );
});

test('emergencyLineHotlines: API rows and tenant rows merge, tenant first', () => {
  const tenant = [{ label: 'Tenant', number: '555-0100' }];
  const api = [
    { label: 'API crisis', number: '988' },
    { label: 'API local', number: '555-0199' },
  ];
  assert.deepEqual(
    emergencyLineHotlines(tenant, api).map((h) => h.label),
    ['Tenant', 'API crisis', 'API local', 'Emergency: call 911'],
  );
});

test('emergencyLineHotlines: malformed and blank entries are dropped', () => {
  const bad = [
    null,
    undefined,
    {},
    { label: '', number: '555' },
    { label: 'No number', number: '  ' },
    { label: 5, number: '555' },
    { label: 'Digits only missing', number: 'call us' },
    { label: 'Good', number: ' 555-0100 ', extra: 1 },
  ] as never;
  const out = emergencyLineHotlines(bad);
  assert.deepEqual(numbers(out), ['555-0100', '911', '988']);
  assert.equal(emergencyLineHotlines('nope' as never).length, 2);
});

const withTenant = (
  hotlines: unknown,
  props: Record<string, unknown> = {},
  v2 = true,
) =>
  renderToStaticMarkup(
    createElement(
      appConfigContext.Provider,
      {
        value: {
          featureFlags: { enableV2Api: v2 },
          search: hotlines === undefined ? {} : { hotlines },
        } as never,
      },
      createElement(EmergencyLine, props),
    ),
  );

test('EmergencyLine render: unset, [] and no provider all give 911 and 988', () => {
  for (const html of [
    withTenant(undefined),
    withTenant([]),
    renderToStaticMarkup(createElement(EmergencyLine)),
  ]) {
    assert.match(html, /always-on-911-link/);
    assert.match(html, /always-on-988-link/);
  }
});

test('EmergencyLine render: tenant list first, 988 not shown twice', () => {
  const html = withTenant([
    { label: 'Local crisis', number: '555-0100' },
    { label: 'Lifeline', number: '9-8-8' },
  ]);
  assert.ok(html.indexOf('555-0100') < html.indexOf('tel:911'));
  assert.equal((html.match(/tel:/g) ?? []).length, 4);
  assert.match(html, /always-on-211-link/);
  assert.match(html, /Lifeline/);
  assert.doesNotMatch(html, /always-on-988-link/);
  assert.match(html, /always-on-911-link/);
});

test('EmergencyLine render: a failed v2 call (no API rows) still shows tenant, 911 and 988', () => {
  const html = withTenant([{ label: 'Tenant line', number: '555-0100' }], {
    hotlines: undefined,
  });
  assert.match(html, /Tenant line/);
  assert.match(html, /tel:911/);
  assert.match(html, /tel:988/);
});

test('EmergencyLine render: the API rows of the results page join the tenant rows', () => {
  const html = withTenant([{ label: 'Tenant', number: '555-0100' }], {
    hotlines: [{ label: 'API row', number: '555-0199' }],
  });
  assert.ok(html.indexOf('Tenant') < html.indexOf('API row'));
  assert.ok(html.indexOf('API row') < html.indexOf('tel:911'));
});

test('searchHotlinesFor: only a v2 tenant gets the list; v1 config stays unchanged', () => {
  const rows = [
    { label: ' Crisis ', number: ' 555-0100 ' },
    { label: '', number: '1' },
  ] as never;
  assert.deepEqual(searchHotlinesFor(true, rows), {
    hotlines: [{ label: 'Crisis', number: '555-0100' }],
  });
  assert.deepEqual(searchHotlinesFor(true, undefined), { hotlines: [] });
  assert.deepEqual(searchHotlinesFor(false, rows), {});
  assert.deepEqual(searchHotlinesFor(undefined, rows), {});
  const v1 = JSON.stringify({ a: 1, ...searchHotlinesFor(false, rows) });
  assert.equal(v1, '{"a":1}');
});

test('buildAppConfig sets search.hotlines through searchHotlinesFor with the v2 flag', () => {
  const src = readFileSync(
    'src/app/(app)/shared/utils/buildAppConfig.ts',
    'utf8',
  );
  assert.match(
    src,
    /\.\.\.searchHotlinesFor\(\s*resourceDirectory\.featureFlags\?\.enableV2Api,\s*resourceDirectory\.search\.searchSettings\.hotlines,?\s*\)/,
  );
});

test('S-13 the danger popup: tenant numbers first, then 911 and 988, no duplicates', async () => {
  const n = (rows: { number: string }[]) => rows.map((r) => r.number);
  const tenant = [{ label: 'County Crisis', number: '555-123-4567' }];
  assert.deepEqual(n(emergencyLineHotlines(undefined, [])), ['911', '988']);
  assert.deepEqual(n(emergencyLineHotlines(tenant, tenant)), [
    '555-123-4567',
    '911',
    '988',
  ]);
  assert.deepEqual(n(emergencyLineHotlines(undefined, tenant)), [
    '555-123-4567',
    '911',
    '988',
  ]);
  assert.deepEqual(n(emergencyLineHotlines(tenant, [])), [
    '555-123-4567',
    '911',
    '988',
  ]);
  const spaced = [{ label: 'Our lifeline', number: '9-8-8' }];
  const out = emergencyLineHotlines(spaced, spaced);
  assert.deepEqual(n(out), ['9-8-8', '911']);
  assert.equal(out[0].label, 'Our lifeline');
  assert.deepEqual(
    n(emergencyLineHotlines(undefined, [{ label: 'A', number: '555' }])),
    ['555', '911', '988'],
  );
});

test('S-13 a tenant without the v2 flag: no tenant hotlines reach the list, the card draws only what it is given', async () => {
  const { HotlineNumbers } =
    await import('../src/app/(app)/features/search/components/emergency-box');
  const rows = [{ label: 'County Crisis', number: '555-123-4567' }];
  const cfg = searchHotlinesFor(false, rows as never);
  assert.deepEqual(cfg, {});
  assert.deepEqual(
    numbers(emergencyLineHotlines((cfg as { hotlines?: never[] }).hotlines)),
    ['911', '988'],
  );
  const html = renderToStaticMarkup(
    createElement(HotlineNumbers, {
      hotlines: [{ label: 'A', number: '555' }],
    }),
  );
  assert.match(html, /tel:555/);
  assert.doesNotMatch(html, /tel:911/);
});

test('F-1 the /find guide card: tenant, API, 911 and 988 merge like the results page', async () => {
  const tenant = [{ label: 'County Crisis', number: '5551234567' }];
  const emergencyQ = {
    id: 'emergency',
    type: 'emergency',
    hotlines: tenant,
  } as never;
  assert.deepEqual(
    emergencyLineHotlines(tenant, hotlinesOf(emergencyQ)).map((h) => h.number),
    ['5551234567', '911', '988'],
  );
  assert.deepEqual(
    emergencyLineHotlines(undefined, hotlinesOf(undefined)).map(
      (h) => h.number,
    ),
    ['911', '988'],
  );
});

test('the always-on chip name starts with "Call" and contains its visible text (WCAG 2.5.3)', () => {
  const source = readFileSync(
    'src/app/(app)/features/search/components/emergency-line.tsx',
    'utf8',
  );
  assert.match(source, /'Call \{\{label\}\}: \{\{number\}\}'/);
  assert.match(source, /'Call \{\{label\}\}'/);
  assert.match(source, /\{hotlineText\(line\)\}/);
});

test('EmergencyLine: 911, 988 and 211 each carry one plain help line, tenant lines do not', () => {
  const html = renderToStaticMarkup(
    createElement(
      appConfigContext.Provider,
      {
        value: {
          search: { hotlines: [{ label: 'Local line', number: '555-0100' }] },
        } as never,
      },
      createElement(EmergencyLine),
    ),
  );
  assert.match(html, /data-testid="always-on-911-link"/);
  assert.match(html, /data-testid="always-on-988-link"/);
  assert.match(html, /data-testid="always-on-555-0100-link"/);
  assert.equal(html.match(/data-state="closed"/g)?.length, 3);
  assert.equal(
    hotlineHelp({ label: 'Emergency', number: '911' })?.text,
    '911: police, fire or ambulance, now.',
  );
  assert.equal(
    hotlineHelp({ label: 'Crisis line', number: '988' })?.text,
    '988: call or text if you feel unsafe or in emotional crisis.',
  );
  assert.equal(
    hotlineHelp({ label: '211', number: '211' })?.text,
    '211: call center for local help and services.',
  );
  assert.equal(
    hotlineHelp({ label: 'Local line', number: '555-0100' }),
    undefined,
  );
});

test('EmergencyLine: help lines are portal tooltips on desktop only, opened by hover and focus', () => {
  const html = renderToStaticMarkup(createElement(EmergencyLine));
  assert.doesNotMatch(html, /role="tooltip"/);
  assert.doesNotMatch(html, /police, fire or ambulance/);
  const source = readFileSync(
    'src/app/(app)/features/search/components/emergency-line.tsx',
    'utf8',
  );
  assert.match(source, /<TooltipTrigger asChild>\{button\}<\/TooltipTrigger>/);
  assert.match(source, /data-testid=\{`always-on-\$\{line\.number\}-help`\}/);
  assert.match(source, /className="hidden [^"]*\bmd:block"/);
});

test('the crisis popup adds a short label per default line, in English and Spanish', () => {
  const source = readFileSync(
    'src/app/(app)/features/search/components/emergency-box.tsx',
    'utf8',
  );
  assert.ok(source.includes('hotline-${line.number}-label'));
  assert.equal(source.match(/<ShortLabel line=/g)?.length, 3);
  for (const [lang, a, b] of [
    ['en', 'Emergency', 'Emotional crisis'],
    ['es', 'Emergencia', 'Crisis emocional'],
  ]) {
    const strings = JSON.parse(
      readFileSync(`public/locales/${lang}/common.json`, 'utf8'),
    );
    assert.equal(strings.v2_hotline_short_911, a);
    assert.equal(strings.v2_hotline_short_988, b);
  }
});

test('help lines exist in English and Spanish', () => {
  for (const [lang, expect] of [
    ['en', /^911: police/],
    ['es', /^911: /],
  ] as const) {
    const strings = JSON.parse(
      readFileSync(`public/locales/${lang}/common.json`, 'utf8'),
    );
    assert.match(strings.v2_hotline_help_911, expect);
    assert.ok(strings.v2_hotline_help_988.startsWith('988: '));
  }
});

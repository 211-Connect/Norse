import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { websiteHost } from '../src/app/(app)/features/search/components/search-card-components/action-tooltip';

const dir = 'src/app/(app)/features/search/components';
const read = (f: string) => readFileSync(`${dir}/${f}`, 'utf8');

test('websiteHost: host without www, bad input stays', () => {
  assert.equal(websiteHost('https://www.example.org/a?b=1'), 'example.org');
  assert.equal(websiteHost('not a url'), 'not a url');
});

test('compact See more uses the same highlight outline as Call, Website and Directions', () => {
  const s = read('search-card-components/action-buttons.tsx');
  assert.match(s, /variant: compact \? 'highlight' : viewDetailsButtonVariant/);
});

test('a virtual card has no Directions button and the address row shows a globe and Virtual', () => {
  const s = read('search-card-components/action-buttons.tsx');
  assert.match(s, /\{!virtualCard && \(\s*<GetDirectionsButton/);
  assert.match(s, /Boolean\(result\.virtual\) && appConfig\.featureFlags\.enableV2Api/);
  assert.doesNotMatch(s, /border-dashed/);
  assert.match(s, /Number\(!virtual\)/);
  const a = readFileSync(
    'src/app/(app)/features/resource/components/resource-components/address.tsx',
    'utf8',
  );
  assert.match(a, /icon=\{virtualV2 \? Globe : MapPin\}/);
});

test('the Directions label carries no miles; miles live only in the tooltip', () => {
  const s = read('search-card-components/action-buttons.tsx');
  assert.doesNotMatch(s, /get_directions'\)\} · \$\{distance\}/);
  assert.doesNotMatch(s, /<GetDirectionsButton(?:(?!\/>)[\s\S])*text=/);
  assert.match(s, /directions_tooltip/);
});

test('the fold toggle is plain text, not an outlined button', () => {
  const s = read('fold-toggle.tsx');
  assert.doesNotMatch(s, /<Button/);
  assert.doesNotMatch(s, /rounded-full|min-h-11/);
});

test('v1 cards keep their buttons: tooltips only wrap in the compact card', () => {
  const s = read('search-card-components/action-buttons.tsx');
  assert.match(s, /compact \?\s*\(\s*<ActionTooltip/);
});

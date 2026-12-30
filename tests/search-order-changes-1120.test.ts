import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { keepsGuideOpen } from '../src/app/(app)/features/search/v2/guide-rules';
import { everywhereFirst } from '../src/app/(app)/shared/hooks/api/use-locations';

const SRC = new URL('../src/app/(app)/', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, SRC), 'utf8');

const FIND_PAGE = '[locale]/(home)/find/page.tsx';
const LOCATION_BAR = 'shared/components/search/location-search-bar.tsx';
const V2_PLACE_BOXES = [
  'features/search/components/landing-location.tsx',
  'features/search/components/results-place-step.tsx',
  'shared/components/search/search-guide.tsx',
  'shared/components/search/search-inline-box.tsx',
];
const AUTOCOMPLETE = 'shared/components/ui/autocomplete/autocomplete.tsx';
const GUIDE = 'shared/components/search/search-guide.tsx';

test('/find: the server results view (SeoResults) is gone', () => {
  const src = read(FIND_PAGE);
  assert.doesNotMatch(src, /SeoResults|fetchV2Server|showsResultsView/);
  assert.equal(
    existsSync(new URL('features/search/components/seo-results.tsx', SRC)),
    false,
  );
});

test('/find: a typed query without refine=1 opens the questions (adds refine=1)', () => {
  const src = read(FIND_PAGE);
  assert.match(
    src,
    /search\.get\('query'\)\?\.trim\(\) && !search\.has\('refine'\)/,
  );
  assert.match(src, /withRefine\.set\('refine', '1'\)/);
  assert.match(src, /redirect\(`\/find\?\$\{withRefine\}`\)/);
});

test('Everywhere is first only for an empty box, an "ev" start, or no match', () => {
  assert.equal(everywhereFirst('', 5, 'Everywhere'), true);
  assert.equal(everywhereFirst('ev', 3, 'Everywhere'), true);
  assert.equal(everywhereFirst('Syracuse', 0, 'Everywhere'), true);
  assert.equal(everywhereFirst('Syracuse', 5, 'Everywhere'), false);
  assert.equal(everywhereFirst('Lincoln County', 8, 'Everywhere'), false);
});

test('clearTo="empty": the X only empties the box and has no "Remove" tooltip', () => {
  const bar = read(LOCATION_BAR);
  assert.match(bar, /keepsEmptyBox = clearTo === 'empty'/);
  assert.match(
    bar,
    /if \(keepsEmptyBox\) \{\s*handleDecommit\(''\);\s*return;/,
  );
  assert.match(bar, /clearButtonTooltip=\{!keepsEmptyBox\}/);
  for (const caller of V2_PLACE_BOXES) {
    assert.match(read(caller), /clearTo="empty"\s+myLocationInList/, caller);
  }
  const auto = read(AUTOCOMPLETE);
  assert.match(auto, /hasText && !clearButtonTooltip && \(/);
  assert.match(auto, /hasText && clearButtonTooltip && \(/);
});

test('clearTo="everywhere" is the default: the X sets Everywhere', () => {
  const bar = read(LOCATION_BAR);
  assert.match(bar, /clearTo = 'everywhere',/);
  assert.match(bar, /handleCommit\(everywhereLabel\);\s*if \(isStandalone\)/);
  assert.doesNotMatch(
    read('shared/components/search/search-dialog.tsx'),
    /clearTo=/,
  );
});

test('the ranking flag only ranks', () => {
  const ranking = read(LOCATION_BAR)
    .split('\n')
    .filter((line) => /\brankEverywhere\b/.test(line))
    .map((line) => line.trim());
  assert.deepEqual(ranking, [
    'rankEverywhere?: boolean;',
    'rankEverywhere = false,',
    '{ rankEverywhere: rankEverywhere && !isStandalone },',
    ': rankEverywhere && isTyping',
    ': rankEverywhere',
  ]);
});

const fakeTarget = (matches: string[]) => ({
  closest: (selector: string) =>
    selector
      .split(',')
      .map((part) => part.trim())
      .some((part) => matches.includes(part))
      ? {}
      : null,
});

test('/find menu: the header and the menu panel keep the questions open', () => {
  assert.equal(keepsGuideOpen(fakeTarget(['header']) as never), true);
  assert.equal(keepsGuideOpen(fakeTarget(['[role="dialog"]']) as never), true);
  assert.equal(
    keepsGuideOpen(fakeTarget(['[data-slot="sheet-overlay"]']) as never),
    true,
  );
  assert.equal(keepsGuideOpen(fakeTarget([]) as never), false);
  assert.equal(keepsGuideOpen(null), false);
  assert.match(
    read(GUIDE),
    /onInteractOutside=\{\(event\) => \{\s*if \(keepsGuideOpen\(event\.target\)\) event\.preventDefault\(\);/,
  );
});

import {
  belowListMaxHeight,
  LIST_MAX_HEIGHT_PX,
  LIST_MIN_HEIGHT_PX,
} from '../src/app/(app)/shared/components/ui/autocomplete/placement';

test('place list: taller, capped, and fits above the keyboard', () => {
  assert.equal(belowListMaxHeight(1000, 300), LIST_MAX_HEIGHT_PX);
  assert.equal(belowListMaxHeight(450, 200), 154);
  assert.equal(belowListMaxHeight(400, 380), LIST_MIN_HEIGHT_PX);
  const src = read(AUTOCOMPLETE);
  assert.match(
    src,
    /inFlowList = placement === 'below' && !positionBelowElementId/,
  );
  assert.match(src, /window\.visualViewport\?\.height/);
  assert.equal(belowListMaxHeight(590, 369, 16), 205);
  assert.match(src, /scrollRegionMaxBottom\(input\)/);
  assert.match(
    src,
    /floatingRefs\.setFloating\(inFlowList \? null : element\)/,
  );
});

test('location x: leaving the emptied box does not put the old place back', () => {
  const src = read('shared/components/ui/autocomplete/use-autocomplete.ts');
  assert.match(
    src,
    /autoSelectOnBlurIndex != null &&[\s\S]{0,80}!\(skipBlurPickWhenEmpty && inputText\.trim\(\) === ''\)/,
  );
});

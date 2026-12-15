import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const dir = 'src/app/(app)/features/search/components';
const read = (f: string) => readFileSync(`${dir}/${f}`, 'utf8');
const guideSrc = () =>
  readFileSync(
    'src/app/(app)/shared/components/search/search-guide.tsx',
    'utf8',
  );

test('v2 card shows the website line whenever the layout lists it', () => {
  const registry = read('card-component-registry.tsx');
  assert.match(
    registry,
    /case SearchCardComponentId\.WEBSITE:\s*return Boolean\(result\.website\);/,
  );
  assert.doesNotMatch(read('card-layout-renderer.tsx'), /hasActionButtons/);
});

import { visibleOptions } from '../src/app/(app)/features/search/v2/v2-contract';

test('the first question has no Back button, in the guide and beside the results', () => {
  assert.match(guideSrc(), /const backButton = canGoBack \? \(/);
  assert.doesNotMatch(guideSrc(), /onBackToSearch/);
  const followUp = read('search-follow-up.tsx');
  assert.match(followUp, /\{canGoBack && \(\s*<BackButton/);
  assert.doesNotMatch(followUp, /SEARCH_INPUT_ID/);
});

test('/find: the payoff line sits inside the question column, under the title', () => {
  const src = guideSrc();
  assert.equal(src.match(/data-testid="find-payoff"/g)?.length, 2);
  assert.match(
    src,
    /<\/h2>\s*\{onPage && \(\s*<p\s+className="text-muted-foreground text-sm"\s+data-testid="find-payoff"/,
  );
  assert.match(src, /className="mt-\[5px\] -ml-2"/);
});

test('crisis panel: See regular results shares the line of the someone-else note', () => {
  const src = read('emergency-box.tsx');
  assert.match(
    src,
    /flex flex-wrap items-center gap-x-3[\s\S]*v2_crisis_someone_else[\s\S]*crisis-not-crisis/,
  );
  for (const [lang, text] of [
    ['en', 'See regular results'],
    ['es', 'Ver resultados normales'],
  ]) {
    const json = JSON.parse(
      readFileSync(`public/locales/${lang}/common.json`, 'utf8'),
    );
    assert.equal(json.v2_crisis_not_crisis, text);
  }
});

test('a question beside the results uses the same title size as the others', () => {
  assert.doesNotMatch(read('search-follow-up.tsx'), /beside && 'text-sm'/);
});

test('a question shows at most 3 options, also when the API marks some secondary', () => {
  const options = ['a', 'b', 'c', 'd', 'e'].map((label, i) => ({
    label,
    value: label,
    secondary: i >= 4 ? true : undefined,
  }));
  const { shown, hidden } = visibleOptions({ id: 'q' }, options, false, 3);
  assert.deepEqual(
    shown.map((o) => o.label),
    ['a', 'b', 'c'],
  );
  assert.equal(hidden, 2);
  assert.equal(visibleOptions({ id: 'q' }, options, false).shown.length, 4);
  assert.equal(visibleOptions({ id: 'q' }, options, true, 3).shown.length, 5);
});

test('crisis results: Show fewer sits after the extra lines', () => {
  const src = read('render-results-v2.tsx');
  assert.match(src, /\{!moreOpen && crisisMoreToggle\}/);
  assert.match(src, /\{moreOpen && crisisMoreToggle\}/);
});

test('the Matches select sits in the Sort row at every width', () => {
  const src = read('results-toolbar-v2.tsx');
  assert.match(
    src,
    /<ResultsSortV2 \/>\s*\{tabs\.length > 0 && \(\s*<MatchesSelect/,
  );
  assert.doesNotMatch(
    read('matches-select.tsx'),
    /max-md:hidden"\s+data-testid="matches-select"|hidden md:/,
  );
});

test('phone map: zoom buttons keep one width when Recenter appears', () => {
  const src = readFileSync(
    'src/app/(app)/shared/components/map/maplibre/map.tsx',
    'utf8',
  );
  assert.match(src, /size-8 max-md:size-11/);
  assert.doesNotMatch(src, /'border-t max-md:size-11'/);
});

import { sameLabels } from '../src/app/(app)/features/search/v2/question-types';

test('the confirm button reads Looks good only while the picks equal the pre-ticks', () => {
  assert.equal(sameLabels(['a', 'b'], ['b', 'a']), true);
  assert.equal(sameLabels(['a'], ['a', 'b']), false);
  assert.equal(sameLabels(['a'], []), false);
  assert.match(guideSrc(), /t\('v2_looks_good', 'Looks good'\)/);
  assert.match(
    read('search-follow-up.tsx'),
    /t\('v2_looks_good', 'Looks good'\)/,
  );
  for (const l of ['en', 'es'])
    assert.match(
      readFileSync(`public/locales/${l}/common.json`, 'utf8'),
      /"v2_looks_good"/,
    );
});

test('/find folds Other inside Show more, like the beside-results question', () => {
  const src = guideSrc();
  assert.match(
    src,
    /const foldsOther = Boolean\(question\?\.allow_other\) && !showAll;/,
  );
  assert.match(src, /question\.allow_other && !foldsOther/);
});

test('every results-page question folds Other inside Show more, not only beside the results', () => {
  assert.match(
    read('search-follow-up.tsx'),
    /const foldsOther = Boolean\(v2\?\.allow_other\) && !showAll;/,
  );
});

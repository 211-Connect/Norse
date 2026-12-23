import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const SEARCH = 'src/app/(app)/features/search/components/';
const SHARED = 'src/app/(app)/shared/components/search/';
const read = (path: string) => readFileSync(path, 'utf8');
const column = () => read(SEARCH + 'filter/filter-column-v2.tsx');
const shell = () => read(SEARCH + 'search-page-shell-v2.tsx');

test('one data-view attribute on the shell carries the expert layout', () => {
  assert.match(shell(), /data-view=\{view\}/);
  assert.match(
    shell(),
    /view = hideSupplementaryContent \? 'simple' : viewMode/,
  );
  assert.match(
    shell(),
    /group-data-\[view=expert\]\/view:md:\[--filter-col:16rem\]/,
  );
});

test('the expert column shows from computer width, also with no filters', () => {
  assert.match(column(), /if \(!hasFilterColumn && !expert\) return null;/);
  assert.match(column(), /group-data-\[view=expert\]\/view:block/);
});

test('the column holds place, radius, sort and filters in that order', () => {
  const source = column();
  const order = [
    'ref={setPlaceHost}',
    '<FilterPanelDistance',
    '<ResultsSortV2 asList',
    '<Filters',
  ].map((part) => source.indexOf(part));
  assert.ok(order.every((at) => at > 0));
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
  );
  assert.match(source, /\{expert && \(/);
});

test('the toolbar drops Sort and Filter only in the expert view', () => {
  assert.match(
    read(SEARCH + 'results-toolbar-v2.tsx'),
    /contents group-data-\[view=expert\]\/view:hidden">\s*<ResultsSortV2 \/>/,
  );
  assert.match(
    read(SEARCH + 'toolbar-filter-button.tsx'),
    /min-\[1400px\]:hidden group-data-\[view=expert\]\/view:hidden/,
  );
});

test('the column reuses the one place editor of the search box', () => {
  const box = read(SHARED + 'search-inline-box.tsx');
  assert.equal(box.match(/<LocationSearchBar/g)?.length, 1);
  assert.match(box, /createPortal\(columnPlace, columnHost\)/);
});

test('the column radius does not reuse the ids of the place line', () => {
  assert.match(column(), /idSuffix="-column"/);
  assert.match(
    read(SHARED + 'distance-select.tsx'),
    /DISTANCE_SELECT_TRIGGER_ID \+ idSuffix/,
  );
});

test('the expert column does not print', () => {
  assert.match(column(), /print:hidden!/);
});

test('the column sort list gets the same order as the menu when a list has no text', () => {
  assert.match(
    read(SEARCH + 'results-sort-v2.tsx'),
    /<SortSelect isV2=\{isV2\} textless=\{textless\} asList=\{asList\} \/>/,
  );
  const select = read(SEARCH + 'sort-select.tsx');
  const radios = select.slice(select.indexOf('if (asList)'));
  assert.match(select, /currentSort = shownSort\(sort, textless\)/);
  assert.match(radios, /sortOptions\.map/);
  assert.match(radios, /checked=\{option\.value === currentSort\}/);
});

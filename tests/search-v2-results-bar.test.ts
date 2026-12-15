import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(`src/app/(app)/${path}`, 'utf8');

test('the results bar has the Matches select and the tools, with no More tools menu', () => {
  const bar = read('features/search/components/results-toolbar-v2.tsx');
  assert.match(bar, /<MatchesSelect/);
  assert.match(bar, /\{tools\}/);
  assert.doesNotMatch(bar, /more-tools|more_tools|NeedTabs(?!FailedNotice)/);
});

test('Print and Share stay in the results bar at every width, not in the header', () => {
  const section = read('features/search/components/results-section.tsx');
  assert.doesNotMatch(section, /createPortal|moreToolsSlotAtom/);
  assert.match(section, /<ResultsToolbarV2 tools=\{tools\}/);
  const header = read('shared/components/header.tsx');
  assert.doesNotMatch(header, /HeaderMoreTools/);
  assert.equal(existsSync('src/app/(app)/shared/store/more-tools.ts'), false);
});

test('the Matches select is labelled Matches', () => {
  const select = read('features/search/components/matches-select.tsx');
  assert.match(select, /t\('matches_label'/);
});

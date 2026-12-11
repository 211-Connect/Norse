import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const APP = 'src/app/(app)/features/search/components/';
const read = (name: string) => readFileSync(APP + name, 'utf8');

const v2Call = (source: string) =>
  source.slice(source.indexOf('<SearchPageShellV2'));

test('the shell hands the landing header and footer to the v2 shell', () => {
  const call = v2Call(read('search-page-shell.tsx')).split('/>')[0];
  assert.match(call, /resultsHeader=\{resultsHeader\}/);
  assert.match(call, /resultsFooter=\{resultsFooter\}/);
});

test('the v2 shell puts the header and footer in the results column', () => {
  const source = read('search-page-shell-v2.tsx');
  const section = source
    .slice(source.indexOf('<ResultsSection'))
    .split('/>')[0];
  assert.match(section, /header=\{resultsHeader\}/);
  assert.match(section, /footer=\{resultsFooter\}/);
});

test('the v1 branch still passes the header and footer unchanged', () => {
  const source = read('search-page-shell.tsx');
  const v1 = source.slice(source.indexOf('<ResultsSection'));
  assert.match(v1, /header=\{resultsHeader\}/);
  assert.match(v1, /footer=\{resultsFooter\}/);
});

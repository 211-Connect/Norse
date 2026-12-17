import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const dir = 'src/app/(app)/features/search/components';
const read = (f: string) => readFileSync(`${dir}/${f}`, 'utf8');

test('compact cards open by a disclosure button; Visit page is a link', () => {
  const s = read('search-card-components/action-buttons.tsx');
  assert.match(s, /CardOpenButton/);
  assert.match(s, /call_to_action\.visit_page/);
  const button = read('search-card-components/card-open-button.tsx');
  assert.match(button, /aria-expanded=\{isOpen\}/);
  assert.match(button, /aria-controls/);
});

test('an open card closes on a click away or Escape, never on scroll', () => {
  const s = read('../hooks/useCloseOnClickAway.ts');
  assert.match(s, /addEventListener\('click'/);
  assert.match(s, /'Escape'/);
  assert.doesNotMatch(s, /'scroll'/);
});

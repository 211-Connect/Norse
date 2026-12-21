import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const app = 'src/app/(app)';
const read = (f: string) => readFileSync(`${app}/${f}`, 'utf8');

test('Use my location is disabled until the geocoder adapter exists', () => {
  const s = read('shared/components/search/use-my-location-button.tsx');
  assert.match(s, /disabled=\{!adapter\}/);
});

test('Website link name contains its visible URL, on cards and the detail page', () => {
  for (const f of [
    'features/search/components/search-card-components/website.tsx',
    'features/resource/components/resource-components/website.tsx',
  ]) {
    const s = read(f);
    assert.match(s, /urlAriaLabel=\{`\$\{t\('website'\)\}: \$\{\w+\.website\}`\}/);
    assert.doesNotMatch(s, /getDisplayHost/);
  }
});

test('card toggle keeps its visible text at the start of its name', () => {
  const s = read(
    'features/search/components/search-card-components/card-open-button.tsx',
  );
  assert.doesNotMatch(s, /aria-label=\{`\$\{text\}: \$\{name\}`\}/);
  assert.match(s, /<span className="sr-only">: \{name\}<\/span>/);
});

test('the focus proxy input is hidden from assistive tech', () => {
  const s = read('shared/lib/focus-proxy.ts');
  assert.match(s, /setAttribute\('aria-hidden', 'true'\)/);
});

test('the age filter input id comes from useId, not a fixed string', () => {
  const s = read('features/search/components/filter/age-filter.tsx');
  assert.match(s, /useId\(\)/);
  assert.doesNotMatch(s, /age-filter-input/);
});

test('the search box closes on click and ignores a target already removed', () => {
  const box = read('shared/components/search/search-inline-box.tsx');
  assert.match(box, /events: \['click'\]/);
  const hook = read('shared/hooks/use-on-pointer-down-outside.ts');
  assert.match(hook, /isConnected\) return/);
});

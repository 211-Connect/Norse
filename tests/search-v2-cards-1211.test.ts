import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const dir = 'src/app/(app)/features/search/components';
const read = (f: string) => readFileSync(`${dir}/${f}`, 'utf8');

test('the fold toggle is plain text, not an outlined button', () => {
  const s = read('fold-toggle.tsx');
  assert.doesNotMatch(s, /<Button/);
  assert.doesNotMatch(s, /rounded-full|min-h-11/);
});

test('only the result card address row is virtual-only; fold-locations and the detail page keep the full address', () => {
  const a = readFileSync(
    'src/app/(app)/features/resource/components/resource-components/address.tsx',
    'utf8',
  );
  assert.match(a, /virtualLabelOnly = false/);
  assert.match(a, /isVirtual && virtualLabelOnly && featureFlags\.enableV2Api/);
  assert.match(
    read('search-card-components/address.tsx'),
    /virtualLabelOnly = true/,
  );
  assert.match(read('fold-locations.tsx'), /virtualLabelOnly=\{false\}/);
});

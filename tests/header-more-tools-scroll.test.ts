import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(
  'src/app/(app)/shared/components/header-more-tools.tsx',
  'utf8',
);

test('more-tools panel re-anchors on scroll, not only on resize', () => {
  assert.match(
    source,
    /addEventListener\('scroll', place, (true|\{[^}]*capture: true[^}]*\})\)/,
  );
  assert.match(
    source,
    /removeEventListener\('scroll', place, (true|\{[^}]*capture: true[^}]*\})\)/,
  );
});

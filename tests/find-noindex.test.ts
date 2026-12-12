import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = readFileSync(
  'src/app/(app)/[locale]/(home)/find/page.tsx',
  'utf8',
);

test('/find metadata is noindex through the shared landing helper', () => {
  assert.match(source, /noindexWhen/);
  assert.match(source, /\.\.\.noindexWhen\(true\)/);
});

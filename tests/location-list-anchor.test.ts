import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const SRC = 'src/app/(app)';
const FORM_ANCHOR_HOST = 'shared/components/search/search-dialog.tsx';

const tsxFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return tsxFiles(path);
    return path.endsWith('.tsx') ? [path] : [];
  });

const locationBars = (source: string): string[] =>
  [...source.matchAll(/<LocationSearchBar\b[\s\S]*?\/>/g)].map((m) => m[0]);

test('a location box outside the search dialog anchors its list to its own input', () => {
  const offenders = tsxFiles(SRC)
    .filter((path) => !path.endsWith(FORM_ANCHOR_HOST))
    .flatMap((path) =>
      locationBars(readFileSync(path, 'utf8'))
        .filter((bar) => !/mode="standalone"/.test(bar))
        .filter((bar) => !/anchorList="input"/.test(bar))
        .map(() => path),
    );
  assert.deepEqual(offenders, []);
});

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

import { savedSectionHeading } from '../src/app/(app)/shared/serverActions/printableDirectories/savedSectionHeading';

const heading = (locale: string) =>
  JSON.parse(fs.readFileSync(`public/locales/${locale}/common.json`, 'utf8'))
    .printable_directories.save_query.default_heading;

test('a saved section is headed in the language of its directory', async () => {
  assert.notEqual(heading('es'), heading('en'));
  assert.equal(await savedSectionHeading('query', 'es'), heading('es'));
  assert.equal(await savedSectionHeading('query', 'en'), 'Saved searches');
});

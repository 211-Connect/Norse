// Every `'use server'` file is a public API (docs/public-endpoint-protection.md). This lists them all with
// how each is protected, so a new one cannot appear unnoticed.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';

const SRC = join(import.meta.dirname, '../src');
const ACTIONS = 'app/(app)/shared/serverActions';

/** Files protected by `guardAction`. */
const GUARDED = [
  'favorites/getFavoriteList.ts',
  'geocoding/forwardGeocode.ts',
  'geocoding/reverseGeocode.ts',
  'guides/makeGuide.ts',
  'printableDirectories/getPrintableDirectoryPublicPreview.ts',
  'resources/loadResources.ts',
  'search/classifySearch.ts',
  'search/getPrintableDirectoryData.ts',
  'search/suggestSearch.ts',
  'shortUrl/shortenUrl.ts',
];

/** Folders whose other actions Norse-API authorizes with the visitor's own sign-in token. */
const SIGNED_IN = ['favorites/', 'printableDirectories/'];

/** Returns static texts only. */
const STATIC = ['i18n/getErrorTranslationData.ts'];

/** Called by the CMS admin: `getSignedInPayload`. */
const CMS = [
  'payload/collections/ResourceDirectories/actions/findSearchEngineByTenantId.ts',
  'payload/collections/ResourceDirectories/actions/getEnglishData.ts',
  'payload/collections/Tenants/actions/findTenantNameById.ts',
  'payload/collections/Tenants/actions/getTenantTrustedDomain.ts',
  'payload/collections/Tenants/components/actions/getTenantLocales.ts',
];

/** Payload's own admin server functions, which check access themselves (generated file). */
const PAYLOAD = ['app/(payload)/layout.tsx'];

const read = (file: string) => readFileSync(join(SRC, file), 'utf8');

const actionFiles = readdirSync(SRC, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
  .map((entry) => relative(SRC, join(entry.parentPath, entry.name)))
  .filter((file) => /^\s*['"]use server['"]/m.test(read(file)));

test('every Server Action file is listed', () => {
  assert.ok(actionFiles.length > 30, `only ${actionFiles.length} found`);
  const known = new Set([
    ...GUARDED.map((file) => `${ACTIONS}/${file}`),
    ...STATIC.map((file) => `${ACTIONS}/${file}`),
    ...CMS,
    ...PAYLOAD,
  ]);
  const unknown = actionFiles.filter(
    (file) =>
      !known.has(file) &&
      !SIGNED_IN.some((folder) => file.startsWith(`${ACTIONS}/${folder}`)),
  );
  assert.deepEqual(unknown, []);
});

test('guarded actions call the guard before anything is fetched', () => {
  for (const file of GUARDED) {
    const source = read(`${ACTIONS}/${file}`);
    const exported = source.match(/^export async function /gm)?.length ?? 0;
    const checked = source.match(/guard\.ok/g)?.length ?? 0;
    assert.ok(exported > 0, file);
    assert.equal(checked, exported, `${file}: one check per action`);
    assert.match(source, /guardAction\(/, file);
  }
});

test('actions of signed-in features send the visitor token, or check access', () => {
  for (const file of actionFiles) {
    const name = file.slice(ACTIONS.length + 1);
    if (GUARDED.includes(name)) continue;
    if (!SIGNED_IN.some((folder) => name.startsWith(folder))) continue;
    assert.match(
      read(file),
      /getApiHeaders\([^)]*\btrue,?\s*\)|get\w*Access\(/,
      file,
    );
  }
});

test('CMS actions use the signed-in user and their access rules', () => {
  for (const file of CMS) {
    const source = read(file);
    assert.match(source, /getSignedInPayload\(\)/, file);
    assert.match(source, /overrideAccess: false/, file);
    assert.doesNotMatch(source, /overrideAccess: true/, file);
  }
});

test('refused lookups and lists return null, never an empty answer', () => {
  for (const file of [
    'geocoding/forwardGeocode.ts',
    'geocoding/reverseGeocode.ts',
    'resources/loadResources.ts',
    'search/suggestSearch.ts',
  ]) {
    assert.match(
      read(`${ACTIONS}/${file}`),
      /!guard\.ok\) return null|guard\.ok \? .* : null/,
      file,
    );
  }
});

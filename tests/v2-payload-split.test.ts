import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildHybridSearchConfigCache } from '../src/payload/collections/HybridSearchConfig/utilities/buildHybridSearchConfigCache';
import { featureFlags } from '../src/payload/collections/ResourceDirectories/tabs/featureFlags';
import { migrations } from '../src/payload/migrations/postgres';
import { MAX_HOTLINES, toCacheHotlines } from '../src/utils/hotlines';

const MIGRATIONS_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../src/payload/migrations/postgres',
);
const NEW_MIGRATION = '20261130_150000_v2_ai_flag_and_hotlines';
const PREVIOUS_MIGRATION = '20261130_100837_custom_menu_shared_links';

const build = (
  featureFlagsValue: unknown,
  searchSettings?: unknown,
): ReturnType<typeof buildHybridSearchConfigCache> =>
  buildHybridSearchConfigCache('t1', null, {
    featureFlags: featureFlagsValue,
    search: { searchSettings },
  } as never);

const readJson = (name: string) =>
  JSON.parse(readFileSync(path.join(MIGRATIONS_DIR, `${name}.json`), 'utf8'));

test('ai_classification is on when enableV2Ai is unset or true, off when false', () => {
  assert.equal(build({})?.ai_classification, 'on');
  assert.equal(build({ enableV2Ai: null })?.ai_classification, 'on');
  assert.equal(build({ enableV2Ai: true })?.ai_classification, 'on');
  assert.equal(build({ enableV2Ai: false })?.ai_classification, 'off');
});

test('enable_v2_api is unchanged by the AI flag', () => {
  assert.equal(build({ enableV2Api: true })?.enable_v2_api, true);
  assert.equal(
    build({ enableV2Api: false, enableV2Ai: true })?.enable_v2_api,
    false,
  );
  assert.equal(build({})?.enable_v2_api, false);
});

test('hotlines map through toCacheHotlines and drop a blank label', () => {
  const cache = build(
    {},
    {
      hotlines: [
        { label: ' Crisis ', number: ' 988 ' },
        { label: '  ', number: '911' },
        { label: 'Poison', number: '1-800-222-1222' },
      ],
    },
  );
  assert.deepEqual(cache?.hotlines, [
    { label: 'Crisis', number: '988' },
    { label: 'Poison', number: '1-800-222-1222' },
  ]);
  assert.deepEqual(build({})?.hotlines, []);
});

test('featureFlags tab has exactly one enableV2Api and one enableV2Ai field', () => {
  const fields = (featureFlags as unknown as { fields: { name?: string }[] })
    .fields;
  assert.equal(fields.filter((f) => f.name === 'enableV2Api').length, 1);
  assert.equal(fields.filter((f) => f.name === 'enableV2Ai').length, 1);
  const names = fields.map((f) => f.name);
  assert.equal(names.indexOf('enableV2Ai'), names.indexOf('enableV2Api') + 1);
});

test('the new migration is last and sorts after every other migration', () => {
  assert.equal(migrations[migrations.length - 1].name, NEW_MIGRATION);
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{8}_\d{6}_.+\.(ts|json)$/.test(f))
    .map((f) => f.replace(/\.(ts|json)$/, ''))
    .filter((n) => n !== NEW_MIGRATION);
  for (const name of files) {
    assert.ok(name < NEW_MIGRATION, `${name} sorts after ${NEW_MIGRATION}`);
  }
  assert.equal(
    readdirSync(MIGRATIONS_DIR).filter((f) => f.includes('v2_search_flag'))
      .length,
    0,
  );
});

test('the new snapshot has the hotlines tables, both v2 AI columns and chains to the previous id', () => {
  const snapshot = readJson(NEW_MIGRATION);
  const previous = readJson(PREVIOUS_MIGRATION);
  assert.equal(snapshot.prevId, previous.id);
  assert.notEqual(snapshot.id, previous.id);
  assert.ok(snapshot.tables['public.rds_search_search_settings_hotlines']);
  assert.ok(
    snapshot.tables['public._rds_v_version_search_search_settings_hotlines'],
  );
  assert.ok(snapshot.tables['public.rds'].columns.feature_flags_enable_v2_ai);
  assert.ok(
    snapshot.tables['public._rds_v'].columns.version_feature_flags_enable_v2_ai,
  );
  assert.ok(snapshot.tables['public.rds'].columns.feature_flags_enable_v2_api);
});

test('toCacheHotlines keeps at most MAX_HOTLINES rows, as the admin form does', () => {
  const rows = Array.from({ length: 6 }, (_, i) => ({
    label: `Line ${i}`,
    number: `98${i}`,
  }));
  const cached = toCacheHotlines(rows);
  assert.equal(MAX_HOTLINES, 4);
  assert.equal(cached.length, MAX_HOTLINES);
  assert.deepEqual(
    cached.map((h) => h.label),
    ['Line 0', 'Line 1', 'Line 2', 'Line 3'],
  );
});

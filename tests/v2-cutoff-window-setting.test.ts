import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildHybridSearchConfigCache } from '../src/payload/collections/HybridSearchConfig/utilities/buildHybridSearchConfigCache';
import { search } from '../src/payload/collections/ResourceDirectories/tabs/search';

const findField = (fields: any[], name: string): any => {
  for (const field of fields) {
    if (field.name === name) return field;
    const nested = field.fields && findField(field.fields, name);
    if (nested) return nested;
  }
};

const cached = (searchSettings: unknown) =>
  buildHybridSearchConfigCache('t1', null, {
    search: { searchSettings },
  } as never)?.cutoff_window;

test('the cache carries cutoff_window as saved; unset is null, which Norse-API reads as on', () => {
  for (const value of ['on', 'off', 'evidence']) {
    assert.equal(cached({ cutoffWindow: value }), value);
  }
  assert.equal(cached({ cutoffWindow: null }), null);
  assert.equal(cached({}), null);
  assert.equal(cached(undefined), null);
});

test('cutoffWindow offers on, off and evidence, with no default', () => {
  const field = findField((search as any).fields, 'cutoffWindow');
  assert.ok(field, 'cutoffWindow field exists');
  assert.equal(field.defaultValue, undefined);
  assert.deepEqual(
    field.options.map((o: { value: string }) => o.value),
    ['on', 'off', 'evidence'],
  );
});

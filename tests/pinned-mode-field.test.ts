import assert from 'node:assert/strict';
import { test } from 'node:test';

import { search } from '../src/payload/collections/ResourceDirectories/tabs/search';

const field = (function find(fields: any[]): any {
  for (const f of fields) {
    if (f.name === 'pinnedResourcesMode') return f;
    const nested = f.fields && find(f.fields);
    if (nested) return nested;
  }
})((search as any).fields);

const shown = (enableV2Api: boolean | undefined) =>
  field
    .filterOptions({
      data: { featureFlags: { enableV2Api } },
      options: field.options,
    })
    .map((option: any) => option.value);

const validate = (value: string, enableV2Api: boolean) =>
  field.validate(value, {
    ...field,
    data: { featureFlags: { enableV2Api } },
    req: { t: (key: string) => key },
  });

test('a v2 tenant picks between pinned first and ignore', () => {
  assert.deepEqual(shown(true), ['ignore', 'top']);
});

test('a v1 tenant keeps all three modes', () => {
  assert.deepEqual(shown(false), ['ignore', 'boost', 'top']);
  assert.deepEqual(shown(undefined), ['ignore', 'boost', 'top']);
});

test('a saved boost still saves on a v2 tenant', async () => {
  assert.equal(await validate('boost', true), true);
  assert.notEqual(await validate('nonsense', true), true);
});

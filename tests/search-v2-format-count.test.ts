import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatCount } from '../src/app/(app)/features/search/v2/format-count';

test('a count reads the same whatever language the runtime formats in', () => {
  const original = Number.prototype.toLocaleString;
  const texts = ['en', 'es', 'ne', 'ps', 'ar-EG'].map((runtime) => {
    Number.prototype.toLocaleString = function (locales, options) {
      return original.call(this, locales ?? runtime, options);
    };
    try {
      return formatCount(5403);
    } finally {
      Number.prototype.toLocaleString = original;
    }
  });
  assert.deepEqual([...new Set(texts)], ['5,403']);
});

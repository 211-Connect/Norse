import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  E2E_BYPASS_HEADER,
  E2E_BYPASS_MIN_TOKEN_LENGTH,
  clientHeaderNamesOf,
  createE2eBypassCheck,
  isInternalHeaderName,
} from '../src/lib/arcjet';

const TOKEN = 'a'.repeat(E2E_BYPASS_MIN_TOKEN_LENGTH);

describe('e2e bypass check', () => {
  test('matches only the configured token', () => {
    const check = createE2eBypassCheck(TOKEN);
    assert.equal(check(TOKEN), true);
    assert.equal(check(` ${TOKEN} `), true);
    assert.equal(check(`${TOKEN}b`), false);
    assert.equal(check('a'), false);
    assert.equal(check(''), false);
    assert.equal(check(null), false);
    assert.equal(check(undefined), false);
  });

  test('is off without a token or with a short one', () => {
    for (const token of [undefined, '', '   ', 'a'.repeat(31)]) {
      const check = createE2eBypassCheck(token);
      assert.equal(check(token), false);
      assert.equal(check(TOKEN), false);
    }
  });

  test('the header is never sent to Arcjet', () => {
    assert.equal(isInternalHeaderName(E2E_BYPASS_HEADER), true);
    const headers = new Headers({
      [E2E_BYPASS_HEADER]: TOKEN,
      'user-agent': 'x',
    });
    assert.deepEqual(clientHeaderNamesOf(headers), ['user-agent']);
  });
});

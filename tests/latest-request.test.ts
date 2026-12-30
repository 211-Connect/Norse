import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createLatestRequest } from '../src/app/(app)/shared/lib/latest-request';

const recorder = () => {
  const seen: string[] = [];
  return {
    seen,
    handlers: {
      done: (value: string) => seen.push(value),
      failed: () => seen.push('failed'),
    },
  };
};

test('a rejected action ends in failed', async () => {
  const { seen, handlers } = recorder();
  await createLatestRequest().run(async () => {
    throw new Error('network');
  }, handlers);
  assert.deepEqual(seen, ['failed']);
});

test('a late result of an earlier request changes nothing', async () => {
  const request = createLatestRequest();
  const { seen, handlers } = recorder();
  const first = Promise.withResolvers<string>();
  const late = request.run(() => first.promise, handlers);
  await request.run(async () => 'second', handlers);
  first.resolve('first');
  await late;
  assert.deepEqual(seen, ['second']);
});

test('a cancelled request reports nothing, and its action can see it', async () => {
  const request = createLatestRequest();
  const { seen, handlers } = recorder();
  const gate = Promise.withResolvers<void>();
  let current: boolean | undefined;
  const run = request.run(async (isCurrent) => {
    await gate.promise;
    current = isCurrent();
    throw new Error('network');
  }, handlers);
  request.cancel();
  gate.resolve();
  await run;
  assert.equal(current, false);
  assert.deepEqual(seen, []);
});

import { expect } from '@playwright/test';

function isFailedExpectation(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && 'matcherResult' in error
  );
}

/**
 * Runs one value assertion that a named product fault makes fail. The test
 * stays green only while this assertion, and nothing else, fails with a
 * wrong value: an outage, a missing element or a timeout elsewhere still
 * turns the test red, and so does a fixed fault (remove the call then).
 */
export async function expectKnownProductFault(
  assertion: () => void | Promise<void>,
  reason: string,
) {
  let failure: unknown;
  try {
    await assertion();
  } catch (error) {
    failure = error;
  }
  expect(failure, `Fixed? This no longer fails: ${reason}`).toBeDefined();
  expect(
    isFailedExpectation(failure),
    `A different failure than the known one (${reason}): ${String(failure)}`,
  ).toBe(true);
}

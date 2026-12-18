import { expect } from '@playwright/test';

const ANSI_COLOR = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

const stripAnsi = (text: string) => text.replace(ANSI_COLOR, '');

/**
 * Runs one assertion that a named product or data fault makes fail. The test
 * stays green only while that assertion fails with a message matching `pin`:
 * a different failure (an outage, a missing page, a timeout elsewhere) turns
 * the test red, and so does a fixed fault (remove the call then).
 */
export async function expectKnownProductFault(
  assertion: () => void | Promise<void>,
  reason: string,
  pin: RegExp,
) {
  let failure: unknown;
  try {
    await assertion();
  } catch (error) {
    failure = error;
  }
  expect(failure, `Fixed? This no longer fails: ${reason}`).toBeDefined();
  const message = stripAnsi(
    failure instanceof Error ? failure.message : String(failure),
  );
  expect(
    message,
    `A different failure than the known one (${reason}): ${message}`,
  ).toMatch(pin);
}

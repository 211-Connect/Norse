// The `user-coords` cookie and the `x-user-coords` header (ISS-2945, docs/analytics-context-headers.md).
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import {
  userCoordinatesFromCookie,
  userCoordsFromCookie,
} from '../src/lib/analytics-context/user-coords';
import {
  requestUserCoords,
  syncUserCoordsCookie,
} from '../src/lib/analytics-context/user-coords-client';

describe('userCoordsFromCookie', () => {
  test('turns the cookie into longitude,latitude', () => {
    assert.equal(userCoordsFromCookie('-120.51_46.6'), '-120.51,46.6');
    assert.equal(userCoordsFromCookie('180_-90'), '180,-90');
  });

  test('rejects anything that is not two numbers', () => {
    for (const value of [
      undefined,
      '',
      '-120.51',
      '-120.51,46.6',
      '-120.51_46.6_1',
      '+1_2',
      '.5_1',
      '1e2_3',
      ' -120.5_46.6',
      '-120.5_46.6\r\nx-evil: 1',
    ]) {
      assert.equal(userCoordsFromCookie(value), undefined, String(value));
    }
  });
});

describe('userCoordinatesFromCookie', () => {
  test('turns the cookie into [longitude, latitude] for the cache-hit event', () => {
    assert.deepEqual(
      userCoordinatesFromCookie('-120.51_46.6'),
      [-120.51, 46.6],
    );
    assert.deepEqual(userCoordinatesFromCookie('180_-90'), [180, -90]);
  });

  test('undefined for anything userCoordsFromCookie rejects', () => {
    for (const value of [undefined, '', '-120.51', '1e2_3', '-120.51,46.6']) {
      assert.equal(userCoordinatesFromCookie(value), undefined, String(value));
    }
  });
});

const g = globalThis as Record<string, unknown>;
const originalNavigator = Object.getOwnPropertyDescriptor(
  globalThis,
  'navigator',
);
const stored = `user-coords=-120.51_46.6; Path=/; Max-Age=${365 * 24 * 60 * 60}; SameSite=Lax; Secure`;
const cleared = 'user-coords=; Path=/; Max-Age=0; SameSite=Lax; Secure';
const tick = () => new Promise((resolve) => setImmediate(resolve));

/** A browser whose position requests the test answers: a position, or a `GeolocationPositionError` code. */
function fakeBrowser({
  permission = 'granted' as PermissionState | undefined,
  protocol = 'https:',
} = {}) {
  const writes: string[] = [];
  const pending: Array<(answer: [number, number] | number) => void> = [];
  g.window = { location: { protocol } };
  g.document = {
    set cookie(value: string) {
      writes.push(value);
    },
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      ...(permission && {
        permissions: { query: async () => ({ state: permission }) },
      }),
      geolocation: {
        getCurrentPosition(
          ok: PositionCallback,
          fail: (error: GeolocationPositionError) => void,
        ) {
          pending.push((answer) =>
            typeof answer === 'number'
              ? fail({
                  code: answer,
                  PERMISSION_DENIED: 1,
                } as GeolocationPositionError)
              : ok({
                  coords: { longitude: answer[0], latitude: answer[1] },
                } as GeolocationPosition),
          );
        },
      },
    },
  });
  return {
    writes,
    positionRequests: () => pending.length,
    answer: (answer: [number, number] | number = [-120.51234, 46.60119]) =>
      pending.shift()?.(answer),
  };
}

afterEach(() => {
  delete g.window;
  delete g.document;
  if (originalNavigator) {
    Object.defineProperty(globalThis, 'navigator', originalNavigator);
  }
});

describe('requestUserCoords', () => {
  test('stores the rounded position for a year, then hands over the exact one', () => {
    const browser = fakeBrowser();
    const got: number[][] = [];
    requestUserCoords({ onPosition: (lon, lat) => got.push([lon, lat]) });
    browser.answer();
    assert.deepEqual(browser.writes, [stored]);
    assert.deepEqual(got, [[-120.51234, 46.60119]]);
  });

  test('is not Secure on http', () => {
    const browser = fakeBrowser({ protocol: 'http:' });
    requestUserCoords();
    browser.answer();
    assert.ok(!browser.writes[0].includes('Secure'));
  });

  test('denied clears the cookie; a timeout keeps it', () => {
    const browser = fakeBrowser();
    const errors: number[] = [];
    const onError = (error: GeolocationPositionError) =>
      errors.push(error.code);
    requestUserCoords({ onError });
    browser.answer(3); // TIMEOUT
    requestUserCoords({ onError });
    browser.answer(1); // PERMISSION_DENIED
    assert.deepEqual(browser.writes, [cleared]);
    assert.deepEqual(errors, [3, 1]);
  });
});

describe('syncUserCoordsCookie', () => {
  test('renews the position while location is allowed', async () => {
    const browser = fakeBrowser();
    syncUserCoordsCookie();
    await tick();
    browser.answer();
    assert.deepEqual(browser.writes, [stored]);
  });

  test('clears the cookie otherwise, without asking for a position', async () => {
    for (const permission of ['prompt', 'denied'] as const) {
      const browser = fakeBrowser({ permission });
      syncUserCoordsCookie();
      await tick();
      assert.deepEqual(browser.writes, [cleared], permission);
      assert.equal(browser.positionRequests(), 0, permission);
    }
  });

  test('does nothing when cancelled early or without the Permissions API', async () => {
    const browser = fakeBrowser({ permission: 'denied' });
    syncUserCoordsCookie()();
    await tick();
    assert.deepEqual(browser.writes, []);

    fakeBrowser({ permission: undefined });
    assert.doesNotThrow(() => syncUserCoordsCookie());
  });
});

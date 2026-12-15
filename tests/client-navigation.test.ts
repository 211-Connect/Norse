import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { i18nRouter } from 'next-i18n-router';
import { NextRequest } from 'next/server';

import {
  CLIENT_NAVIGATION_HEADER,
  isClientNavigationRequest,
  markClientNavigation,
} from '../src/lib/client-navigation';

function request(path: string, headers: Record<string, string> = {}) {
  return new NextRequest(`http://localhost:3000${path}`, { headers });
}

function pageHeaders(req: NextRequest) {
  const response = i18nRouter(req, {
    defaultLocale: 'en',
    locales: ['en', 'es'],
  });
  const value = response.headers.get(
    `x-middleware-request-${CLIENT_NAVIGATION_HEADER}`,
  );
  return new Headers(
    value === null ? {} : { [CLIENT_NAVIGATION_HEADER]: value },
  );
}

describe('client navigation header', () => {
  test('an RSC request reaches the page as a client navigation', () => {
    const req = request('/search?query=food', { rsc: '1' });
    markClientNavigation(req);
    assert.equal(isClientNavigationRequest(pageHeaders(req)), true);
  });

  test('a router request with next-url (rsc hidden by Next 16.4) is a client navigation', () => {
    const req = request('/search?query=food', { 'next-url': '/en/search' });
    markClientNavigation(req);
    assert.equal(isClientNavigationRequest(pageHeaders(req)), true);
  });

  test('a request with the _rsc query is a client navigation', () => {
    const req = request('/search?query=food&_rsc=abc');
    markClientNavigation(req);
    assert.equal(isClientNavigationRequest(req.headers), true);
  });

  test('a document load is not a client navigation', () => {
    const req = request('/search?query=food');
    markClientNavigation(req);
    assert.equal(isClientNavigationRequest(pageHeaders(req)), false);
  });

  test('a client cannot forge it on a document load', () => {
    const req = request('/search?query=food', {
      [CLIENT_NAVIGATION_HEADER]: '1',
    });
    markClientNavigation(req);
    assert.equal(isClientNavigationRequest(req.headers), false);
  });
});

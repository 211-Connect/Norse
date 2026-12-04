import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createStore, Provider } from 'jotai';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { QuickExitButton } from '../src/app/(app)/shared/components/quick-exit-button';
import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';
import {
  emergencyPopupOpenAtom,
  searchGuideOpenAtom,
} from '../src/app/(app)/shared/store/dialogs';
import { KEEPS_GUIDE_OPEN_SELECTOR } from '../src/app/(app)/features/search/v2/guide-rules';

const SHARED = 'src/app/(app)/shared/components/';
const read = (name: string) => readFileSync(`${SHARED}${name}`, 'utf8');

function render(
  { enabled = true, popup = false, guide = false } = {},
  store = createStore(),
) {
  store.set(emergencyPopupOpenAtom, popup);
  store.set(searchGuideOpenAtom, guide);
  const config = {
    i18n: { defaultLocale: 'en', locales: ['en'] },
    header: {
      safeExit: {
        enabled,
        text: 'Quick Exit',
        url: 'https://www.google.com',
        target: '_self',
      },
    },
  };
  return renderToStaticMarkup(
    createElement(
      Provider,
      { store },
      createElement(
        appConfigContext.Provider,
        { value: config as never },
        createElement(QuickExitButton),
      ),
    ),
  );
}

test('floating Quick exit: one red link below xl, above every dialog', () => {
  const html = render();
  assert.match(html, /data-testid="quick-exit-floating"/);
  assert.match(html, /href="https:\/\/www\.google\.com/);
  assert.match(html, /bg-red-700/);
  assert.match(html, /xl:hidden/);
  assert.match(html, /fixed [^"]*z-\[60\]/);
  assert.match(html, /min-h-11/);
  assert.doesNotMatch(html, /max-sm:top-2/);
});

test('floating Quick exit: moves to the top right while the phone question layer is open', () => {
  assert.match(render({ guide: true }), /max-sm:top-2 max-sm:right-2/);
});

test('floating Quick exit: steps aside for the emergency popup and a tenant without Quick exit', () => {
  assert.equal(render({ popup: true }), '');
  assert.equal(render({ enabled: false }), '');
});

test('wiring: only a v2 tenant gets the floating button, and its menu lists Quick exit once', () => {
  const wrapper = read('page-wrapper.tsx');
  assert.match(
    wrapper,
    /appConfig\.featureFlags\.enableV2Api && <QuickExitButton \/>/,
  );
  const header = read('header.tsx');
  assert.match(header, /<li key=\{SAFE_EXIT_KEY\}>/);
  assert.match(header, /const mobileSitemap = v2\s*\?/);
  assert.match(header, /key === SAFE_EXIT_KEY/);
  assert.match(header, /sr-only focus-within:not-sr-only/);
  assert.match(header, /\{mobileSitemap\}/);
});

test('floating Quick exit: focus or a press on it keeps the guide open, so it can leave', () => {
  assert.match(render(), /<a [^>]*data-quick-exit/);
  assert.ok(
    KEEPS_GUIDE_OPEN_SELECTOR.split(', ').includes('[data-quick-exit]'),
  );
});

test('wiring: a v2 footer leaves room under the floating button', () => {
  assert.match(
    read('footer.tsx'),
    /enableV2Api &&\s+appConfig\.header\.safeExit\?\.enabled &&\s+'max-xl:pb-20'/,
  );
});

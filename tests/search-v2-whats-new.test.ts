import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Window } from 'happy-dom';
import i18next from 'i18next';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';

import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next/font/google') {
      return {
        url: 'data:text/javascript,export const Open_Sans = () => ({ className: "", variable: "" })',
        shortCircuit: true,
      };
    }
    if (specifier === 'next/image') {
      return {
        url: 'data:text/javascript,export default () => null',
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

const strings = (lng: string) =>
  JSON.parse(readFileSync(`public/locales/${lng}/page-home.json`, 'utf8'));

async function frontPage(lng: 'en' | 'es', enableV2Api: boolean) {
  const win = new Window({ width: 1280, height: 800 });
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  for (const [name, value] of Object.entries({
    window: win,
    document: win.document,
    navigator: win.navigator,
    HTMLElement: win.HTMLElement,
    Element: win.Element,
    Node: win.Node,
    MutationObserver: win.MutationObserver,
    ResizeObserver: Observer,
    IntersectionObserver: Observer,
    getComputedStyle: win.getComputedStyle.bind(win),
    requestAnimationFrame: win.requestAnimationFrame.bind(win),
    cancelAnimationFrame: win.cancelAnimationFrame.bind(win),
  })) {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value,
    });
  }
  win.requestAnimationFrame = globalThis.requestAnimationFrame as never;
  win.scrollTo = () => {};

  const { TourProvider } =
    await import('../src/app/(app)/shared/context/tour-provider');
  const { HeroSection } =
    await import('../src/app/(app)/features/home/components/hero-section');

  const i18n = i18next.createInstance();
  await i18n.init({
    lng,
    ns: ['page-home', 'common'],
    resources: { [lng]: { 'page-home': strings(lng), common: {} } },
  });
  const appConfig = {
    featureFlags: { enableV2Api, showHomePageTour: true },
    search: { texts: {} },
  };

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  const wrap = (
    provider: unknown,
    props: object,
    child: ReturnType<typeof createElement>,
  ) => createElement(provider as never, props as never, child);
  flushSync(() =>
    root.render(
      wrap(
        I18nextProvider,
        { i18n },
        wrap(
          QueryClientProvider,
          { client: new QueryClient() },
          wrap(
            appConfigContext.Provider,
            { value: appConfig },
            wrap(
              AppRouterContext.Provider,
              { value: { push: () => undefined, prefetch: () => undefined } },
              wrap(
                PathnameContext.Provider,
                { value: '/' },
                wrap(
                  SearchParamsContext.Provider,
                  { value: new URLSearchParams() },
                  wrap(
                    TourProvider,
                    { announcement: enableV2Api },
                    createElement(HeroSection),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  await settle();

  const triggers = win.document.querySelectorAll(
    '[data-home-tour-trigger="true"]',
  );
  const open = async () => {
    (triggers[0] as unknown as { click: () => void }).click();
    await settle();
    return win.document.querySelector('[role="dialog"]')!;
  };
  return { triggers, open, close: () => root.unmount() };
}

for (const lng of ['en', 'es'] as const) {
  test(`a v2 front page has one 'See new changes' button that opens the list (${lng})`, async () => {
    const page = await frontPage(lng, true);
    const { see_new_changes, take_a_tour, whats_new } = strings(lng);

    assert.equal(page.triggers.length, 1);
    assert.equal(page.triggers[0].textContent, see_new_changes);
    assert.notEqual(see_new_changes, take_a_tour);

    const dialog = await page.open();
    assert.equal(
      dialog.querySelector('#home-page-tour-title')!.textContent,
      whats_new.title,
    );
    assert.deepEqual(
      [...dialog.querySelectorAll('li')].map((li) => li.textContent),
      Object.values(whats_new.items),
    );
    assert.equal(dialog.querySelectorAll('button').length, 1);
    page.close();
  });
}

test('a v1 front page keeps the two-step tour', async () => {
  const page = await frontPage('en', false);

  assert.equal(page.triggers[0].textContent, strings('en').take_a_tour);
  const dialog = await page.open();
  assert.equal(dialog.querySelectorAll('li').length, 0);
  assert.ok(dialog.textContent.includes(strings('en').tour.step_1.paragraph_1));
  assert.ok(dialog.querySelectorAll('button').length > 1);
  page.close();
});

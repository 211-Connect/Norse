import assert from 'node:assert/strict';
import { test } from 'node:test';

import i18next from 'i18next';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { Footer } from '../src/app/(app)/shared/components/footer';
import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';
import type { AppConfig } from '../src/types/appConfig';

test('a block-level footer disclaimer is not nested in a <p>, which breaks hydration', async () => {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ lng: 'en', resources: {} });
  const page = { enabled: false };
  const appConfig = {
    brand: {},
    footer: { disclaimer: '<p>ZZDISC</p>', customMenu: [] },
    pages: {
      privacyPolicyPage: page,
      termsOfUsePage: page,
      accessibilityPage: page,
    },
    featureFlags: {},
    guides: { enabled: false },
  } as unknown as AppConfig;

  const html = renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(
        appConfigContext.Provider,
        { value: appConfig },
        createElement(Footer),
      ),
    ),
  );

  assert.match(html, /ZZDISC/);
  assert.doesNotMatch(html, /<p[^>]*>(?:(?!<\/p>).)*<p[\s>]/);
});

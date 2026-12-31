import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import i18next from 'i18next';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { CrisisCard } from '../src/app/(app)/features/search/components/emergency-box';
import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';
import type { AppConfig } from '../src/types/appConfig';

const FONT_STUB = `export const Geist = () => ({}); export { Geist as Geist_Mono, Geist as Inter, Geist as Open_Sans };`;
register(
  `data:text/javascript,export const resolve = (id, context, next) => id === 'next/font/google' ? { url: ${JSON.stringify(`data:text/javascript,${encodeURIComponent(FONT_STUB)}`)}, shortCircuit: true } : next(id, context);`,
);

const OWN_HOTLINES = [{ label: 'Our crisis team', number: '555-0100' }];

async function render(node: ReactElement, number?: string): Promise<string> {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ lng: 'en', resources: {} });
  const appConfig = {
    contact: { number },
    search: { hotlines: OWN_HOTLINES },
  } as unknown as AppConfig;
  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(appConfigContext.Provider, { value: appConfig }, node),
    ),
  );
}

async function renderNothingFits(number?: string): Promise<string> {
  const { NothingFitsCard } =
    await import('../src/app/(app)/features/search/components/search-follow-up');
  return render(createElement(NothingFitsCard, { onSubmit: () => {} }), number);
}

test('the nothing-fits card dials the tenant contact number', async () => {
  const html = await renderNothingFits('555-0199');

  assert.match(html, /href="tel:555-0199"[^>]*>555-0199</);
  assert.doesNotMatch(html, /tel:211|>211</);
});

test('the nothing-fits card dials 211 when the tenant has no number', async () => {
  for (const number of [undefined, '']) {
    const html = await renderNothingFits(number);

    assert.match(html, /href="tel:211"[^>]*>211</);
  }
});

test('the crisis card keeps 911, 988 and Text 988 for a tenant with its own numbers', async () => {
  const html = await render(
    createElement(CrisisCard, { questionId: 'q', onNotCrisis: () => {} }),
    '555-0199',
  );

  assert.match(html, /href="tel:911"[^>]*data-testid="crisis-call-911"/);
  assert.match(html, /href="tel:988"[^>]*data-testid="crisis-call-988"/);
  assert.match(html, /href="sms:988"/);
  assert.doesNotMatch(html, /555-0/);
});

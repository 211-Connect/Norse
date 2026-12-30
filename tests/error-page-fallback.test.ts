import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import en from '../public/locales/en/page-500.json';

const errorPage: string = '../src/app/(app)/[locale]/error';

const stubs: Record<string, string> = {
  'next/font/google': 'export const Open_Sans=()=>({className:""})',
  'next/image': 'export default ()=>null',
  'next/link':
    'import {createElement} from "REACT";export default ({href,children})=>createElement("a",{href},children)',
};
const react = import.meta.resolve('react');

registerHooks({
  resolve: (specifier, context, next) =>
    specifier in stubs
      ? {
          url: `data:text/javascript,${encodeURIComponent(stubs[specifier].replace('REACT', react))}`,
          shortCircuit: true,
        }
      : next(specifier, context),
});

test('the error page draws its text before any translation has loaded', async () => {
  const { default: InternalServerError } = await import(errorPage);
  const { appConfigContext } =
    await import('../src/app/(app)/shared/context/app-config-context');
  const appConfig = { i18n: { defaultLocale: 'en' } } as never;
  const html = renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(
        appConfigContext.Provider,
        { value: appConfig },
        createElement(InternalServerError),
      ),
    ),
  );

  assert.ok(html.includes(en.title), html);
  assert.ok(html.includes(en.description), html);
  assert.ok(html.includes(en.back_to_home), html);
  assert.ok(html.includes('href="/"'), html);
  assert.ok(!/911|988/.test(html), html);
});

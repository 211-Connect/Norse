import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const stubs: Record<string, string> = {
  './save-query-to-directory-button':
    'export const SaveQueryToDirectoryButton=(props)=>{globalThis.savedParams=props.queryParams;return null}',
  'next/font/google': 'export const Open_Sans=()=>({className:""})',
  'next/image': 'export default ()=>null',
  'next/navigation':
    'export const useRouter=()=>({push(){}});export const usePathname=()=>"/";export const useSearchParams=()=>new URLSearchParams("query=food&age=7&taxonomy=BD-1800");export const useParams=()=>({});export const redirect=()=>{};export const notFound=()=>{};export const forbidden=()=>{};export const unauthorized=()=>{};export const permanentRedirect=()=>{};export const useSelectedLayoutSegment=()=>null;export const useSelectedLayoutSegments=()=>[]',
  './render-results': 'export const RenderResults=()=>null',
};

const stubFor = (specifier: string): string =>
  Object.entries(stubs).find(([name]) =>
    specifier.endsWith(name.replace(/^\.+/, '')),
  )![1];

registerHooks({
  resolve: (specifier, context, next) =>
    Object.keys(stubs).some((name) =>
      specifier.endsWith(name.replace(/^\.+/, '')),
    )
      ? {
          url: `data:text/javascript,${encodeURIComponent(stubFor(specifier))}`,
          shortCircuit: true,
        }
      : next(specifier, context),
});

test('the save button gets every filter of the search in the URL', async () => {
  const { ResultsSection } =
    await import('../src/app/(app)/features/search/components/results-section');
  const { QueryClient, QueryClientProvider } =
    await import('@tanstack/react-query');
  const { SessionProvider } = await import('next-auth/react');
  const { SearchResultsProvider } =
    await import('../src/app/(app)/features/search/context/search-results-context');
  const { appConfigContext } =
    await import('../src/app/(app)/shared/context/app-config-context');
  const appConfig = {
    featureFlags: {},
    search: {},
    i18n: { locales: ['en'], defaultLocale: 'en' },
  } as never;

  const client = new QueryClient();
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client },
      createElement(
        SessionProvider,
        { session: null } as never,
        createElement(
          appConfigContext.Provider,
          { value: appConfig },
          createElement(SearchResultsProvider, {
            value: {
              results: [{ _id: 'a', id: 'a' }],
              totalResults: 1,
              currentPage: 1,
              filters: {},
              coordinates: null,
            } as never,
            children: createElement(ResultsSection, {
              cardLayout: {} as never,
            }),
          }),
        ),
      ),
    ) as ReactNode,
  );

  client.clear();

  const saved = (globalThis as { savedParams?: Record<string, unknown> })
    .savedParams;
  assert.equal(saved?.age, '7');
  assert.equal(saved?.taxonomy, 'BD-1800');
});

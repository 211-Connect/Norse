import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { Provider } from 'jotai';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const globals = globalThis as typeof globalThis & {
  testSheetPart?: (props: { children?: ReactNode }) => ReactNode;
  testSheetContent?: (props: { side?: string }) => ReactNode;
};
globals.testSheetPart = ({ children }) => children;
globals.testSheetContent = ({ side }) =>
  createElement('div', { 'data-menu-side': side });

const stub = (source: string) => ({
  url: `data:text/javascript,${encodeURIComponent(source)}`,
  shortCircuit: true,
});

const STUBS: Record<string, string> = {
  './ui/sheet': [
    'export const SheetContent = (p) => globalThis.testSheetContent(p);',
    ...[
      'Sheet',
      'SheetDescription',
      'SheetHeader',
      'SheetTitle',
      'SheetTrigger',
    ].map(
      (name) => `export const ${name} = (p) => globalThis.testSheetPart(p);`,
    ),
  ].join(''),
  'next-auth/react':
    'export const useSession = () => ({ data: null, status: "unauthenticated" }); export const signOut = () => {};',
  '../hooks/use-printable-directory-capability':
    'export const usePrintableDirectoryAccess = () => ({});',
  './accessibility/font-size-toggle':
    'export const FontSizeToggle = () => null;',
  './language-switcher': 'export const LanguageSwitcher = () => null;',
  './report-button': 'export const ReportButton = () => null;',
  './link': 'export const Link = () => null;',
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    const source = STUBS[specifier];
    return source ? stub(source) : nextResolve(specifier, context);
  },
});

async function menuSide(enableV2Api: boolean) {
  const { Header } = await import('../src/app/(app)/shared/components/header');
  const { appConfigContext } =
    await import('../src/app/(app)/shared/context/app-config-context');
  const config = {
    i18n: { defaultLocale: 'en', locales: ['en'] },
    featureFlags: { enableV2Api },
    header: { customMenu: [] },
    brand: {},
    newLayout: {},
    accessibility: { fontSize: { allowedValues: [] } },
    guides: { enabled: false },
  };
  const html = renderToStaticMarkup(
    createElement(
      Provider,
      null,
      createElement(
        appConfigContext.Provider,
        { value: config as never },
        createElement(
          AppRouterContext.Provider,
          { value: {} as never },
          createElement(
            PathnameContext.Provider,
            { value: '/en/search' },
            createElement(Header),
          ),
        ),
      ),
    ),
  );
  return /data-menu-side="(\w+)"/.exec(html)?.[1];
}

test('v2 tenant: the menu panel opens from the right', async () => {
  assert.equal(await menuSide(true), 'right');
});

test('v1 tenant: the menu panel still opens from the left', async () => {
  assert.equal(await menuSide(false), 'left');
});

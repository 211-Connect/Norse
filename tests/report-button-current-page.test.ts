import assert from 'node:assert/strict';
import { test } from 'node:test';

import i18next from 'i18next';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Window } from 'happy-dom';

import { ReportButton } from '../src/app/(app)/shared/components/report-button';
import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';
import type { AppConfig } from '../src/types/appConfig';

test('a link opened by long-press or keyboard menu already names the current page', async () => {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ lng: 'en', resources: {} });
  const win = new Window({ url: 'https://tenant.test/search?query=food' });
  Object.assign(globalThis, { window: win, document: win.document });
  const appConfig = {
    header: { feedbackUrl: 'https://forms.test/report' },
  } as unknown as AppConfig;
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  flushSync(() =>
    root.render(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(
          appConfigContext.Provider,
          { value: appConfig },
          createElement(ReportButton),
        ),
      ),
    ),
  );
  const link = host.querySelector('a') as unknown as HTMLAnchorElement;
  const referringUrlAfter = (event: unknown) => {
    link.setAttribute('href', 'https://forms.test/report');
    (link as unknown as { dispatchEvent: (e: unknown) => void }).dispatchEvent(
      event,
    );
    return new URL(link.href).searchParams.get('referring_url');
  };

  assert.equal(
    referringUrlAfter(new win.PointerEvent('pointerdown', { bubbles: true })),
    win.location.href,
  );
  assert.equal(
    referringUrlAfter(new win.FocusEvent('focusin', { bubbles: true })),
    win.location.href,
  );
  root.unmount();
});

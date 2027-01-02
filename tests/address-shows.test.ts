import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

import i18next from 'i18next';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';

const fontStub =
  'data:text/javascript,export const Open_Sans=()=>({className:""})';

registerHooks({
  resolve: (specifier, context, next) =>
    specifier === 'next/font/google'
      ? { url: fontStub, shortCircuit: true }
      : next(specifier, context),
});

const render = async (props: Record<string, unknown>, v2: boolean) => {
  const { appConfigContext } =
    await import('../src/app/(app)/shared/context/app-config-context');
  const { AddressComponent } =
    await import('../src/app/(app)/features/resource/components/resource-components/address');
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ lng: 'es', resources: {} });
  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(
        appConfigContext.Provider,
        { value: { featureFlags: { enableV2Api: v2 } } as never },
        createElement(AddressComponent, props as never),
      ),
    ),
  );
};

const STREET = '1 Main St';

const shown = (html: string) => ({
  text: [STREET, 'Virtual', 'search.address_unavailable'].filter((text) =>
    html.includes(text),
  ),
  globe: html.includes('lucide-globe'),
  blue: /text-primary"[^>]*><div/.test(html),
  confidentialTip: html.includes('class="w-fit"'),
});

const cases = [
  // virtual, address, labelOnly, v2, text, globe, blue, tip
  [false, true, false, true, STREET, false, false, false],
  [false, false, true, true, 'search.address_unavailable', false, false, true],
  [true, true, false, true, STREET, false, false, false],
  [true, true, true, false, STREET, false, false, false],
  [true, true, true, true, 'Virtual', true, true, false],
  [true, false, false, false, 'Virtual', false, false, false],
  [true, false, false, true, 'Virtual', false, true, false],
  [true, false, true, false, 'Virtual', false, false, false],
  [true, false, true, true, 'Virtual', true, true, false],
] as const;

for (const [
  virtual,
  hasAddress,
  labelOnly,
  v2,
  text,
  globe,
  blue,
  tip,
] of cases) {
  test(`virtual=${virtual} address=${hasAddress} labelOnly=${labelOnly} v2=${v2}`, async () => {
    const html = await render(
      {
        resource: {
          id: '1',
          virtual,
          address: hasAddress ? STREET : '',
        },
        withIcon: true,
        virtualLabelOnly: labelOnly,
      },
      v2,
    );
    assert.deepEqual(shown(html), {
      text: [text],
      globe,
      blue,
      confidentialTip: tip,
    });
  });
}

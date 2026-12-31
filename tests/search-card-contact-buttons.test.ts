import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { mock, test } from 'node:test';
import {
  createElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const fontStub =
  'data:text/javascript,export const Open_Sans=()=>({className:""})';

registerHooks({
  resolve: (specifier, context, next) =>
    specifier === 'next/font/google'
      ? { url: fontStub, shortCircuit: true }
      : next(specifier, context),
});

type Props = Record<string, unknown> & {
  children?: ReactNode;
  referralType?: string;
  disabled?: boolean;
  onClick?: () => void;
};

const full = { phone: '2125550100', website: 'https://example.org/help' };

const draw = async (contact: Partial<typeof full>, compact: boolean) => {
  const dir = '../src/app/(app)';
  const { ActionButtonsComponent } = await import(
    `${dir}/features/search/components/search-card-components/action-buttons`
  );
  const { CompactCardContext } = await import(
    `${dir}/features/search/components/search-card-components/compact-card-context`
  );
  const { ReferralButton } = await import(
    `${dir}/shared/components/referral-button`
  );
  const { appConfigContext } = await import(
    `${dir}/shared/context/app-config-context`
  );
  const { ListingAnalyticsProvider } = await import(
    `${dir}/shared/context/listing-analytics-context`
  );
  const { GetDirectionsButton } = await import(
    `${dir}/shared/components/get-directions-button`
  );
  const { TooltipProvider } = await import(
    `${dir}/shared/components/ui/tooltip`
  );
  const result = { _id: 'a', id: '7', name: 'Food Bank', ...contact };
  const buttons: Props[] = [];
  const collect = (node: ReactNode) => {
    if (Array.isArray(node)) return node.forEach(collect);
    if (!isValidElement(node)) return;
    const { type, props } = node as ReactElement<Props>;
    if (type === ReferralButton) buttons.push(props);
    if (type === GetDirectionsButton) return;
    if (typeof type === 'function')
      return collect((type as (p: Props) => ReactNode)(props));
    collect(props.children);
  };
  const Probe = () => {
    const tree = ActionButtonsComponent({ result });
    buttons.length = 0;
    collect(tree);
    return tree;
  };
  const html = renderToStaticMarkup(
    createElement(
      appConfigContext.Provider,
      { value: { search: {} } as never },
      createElement(
        ListingAnalyticsProvider,
        { value: { placement: 'search_card' }, children: null },
        createElement(
          CompactCardContext.Provider,
          { value: compact },
          createElement(TooltipProvider, null, createElement(Probe)),
        ),
      ),
    ),
  );
  const of = (kind: string) =>
    buttons.filter((b) => b.referralType === `${kind}_referral`);
  return { html, call: of('call'), website: of('website') };
};

for (const compact of [false, true]) {
  const size = compact ? 'compact' : 'full';

  test(`${size} card: active Call and Website link out`, async () => {
    const { html, call, website } = await draw(full, compact);
    assert.match(html, /href="tel:[^"]*2125550100"/);
    assert.match(html, /href="https:\/\/example\.org\/help" target="_blank"/);
    assert.deepEqual(
      [...call, ...website].map((b) => Boolean(b.disabled)),
      [false, false],
    );
  });

  test(`${size} card: Call and Website without a value`, async () => {
    const { html, call, website } = await draw({}, compact);
    assert.doesNotMatch(html, /tel:|target="_blank" rel[^>]*view_website/);
    assert.deepEqual(
      [...call, ...website].map((b) => b.disabled),
      compact ? [] : [true, true],
    );
  });

  test(`${size} card: a click on Call and Website is counted`, async () => {
    const { call, website } = await draw(full, compact);
    const sent: string[] = [];
    const page = { dataLayer: [] as object[], addEventListener: () => {} };
    mock.timers.enable({ apis: ['setTimeout'] });
    mock.method(globalThis, 'fetch', async (_: unknown, init: RequestInit) => {
      sent.push(String(init.body));
      return new Response();
    });
    Object.assign(globalThis, {
      window: page,
      document: { documentElement: {}, addEventListener: () => {} },
    });
    try {
      call[0].onClick?.();
      website[0].onClick?.();
      mock.timers.tick(5_000);
    } finally {
      Reflect.deleteProperty(globalThis, 'window');
      Reflect.deleteProperty(globalThis, 'document');
      mock.timers.reset();
      mock.restoreAll();
    }
    assert.deepEqual(
      sent
        .flatMap((body) => JSON.parse(body).events)
        .map((e) => [e.event, e.serviceAtLocationId]),
      [
        ['phone_click', '7'],
        ['website_button_click', '7'],
      ],
    );
    assert.deepEqual(page.dataLayer, [
      { resourceId: '7', event: 'website_button_click' },
    ]);
  });
}

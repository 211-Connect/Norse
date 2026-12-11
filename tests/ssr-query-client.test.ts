import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { type ComponentProps, createElement, type ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { useQuery } from '@tanstack/react-query';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'nextjs-toploader') {
      return {
        url: 'data:text/javascript,export default () => null',
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});

const { Providers } =
  await import('../src/app/(app)/shared/components/providers');

const SEEN_BY_ANOTHER_REQUEST = 'cached for another person';

function SeedsCache() {
  useQuery({
    queryKey: ['ssr-shared-cache-probe'],
    queryFn: () => SEEN_BY_ANOTHER_REQUEST,
    initialData: SEEN_BY_ANOTHER_REQUEST,
  });
  return null;
}

function ReadsCache() {
  const { data } = useQuery({
    queryKey: ['ssr-shared-cache-probe'],
    queryFn: () => 'fetched',
  });
  return createElement('p', null, data ?? 'empty');
}

function renderRequest(child: ReactElement) {
  return renderToString(
    createElement(
      Providers,
      {
        appConfig: {},
        device: 'desktop',
        fontSize: 'md',
        session: null,
      } as ComponentProps<typeof Providers>,
      child,
    ),
  );
}

test('one server request does not see the query cache of another', () => {
  renderRequest(createElement(SeedsCache));

  const html = renderRequest(createElement(ReadsCache));

  assert.match(html, /<p>empty<\/p>/);
  assert.doesNotMatch(html, new RegExp(SEEN_BY_ANOTHER_REQUEST));
});

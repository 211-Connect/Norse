import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const fontStub =
  'data:text/javascript,export const Open_Sans=()=>({className:""})';

registerHooks({
  resolve: (specifier, context, next) =>
    specifier === 'next/font/google'
      ? { url: fontStub, shortCircuit: true }
      : next(specifier, context),
});

const spokenName = async (distance?: string) => {
  const { GetDirectionsButton } =
    await import('../src/app/(app)/shared/components/get-directions-button');
  const data = { id: '1', name: 'Food Bank' } as never;
  return /aria-label="([^"]*)"/.exec(
    renderToStaticMarkup(
      createElement(GetDirectionsButton, { data, distance }),
    ),
  )?.[1];
};

test('the spoken name of the directions button says the visible miles', async () => {
  assert.equal(
    await spokenName('10 mi'),
    'call_to_action.get_directions, 10 mi, Food Bank modal.share.opens_in_new_tab',
  );
});

test('the spoken name is unchanged without miles', async () => {
  assert.equal(
    await spokenName(),
    'call_to_action.get_directions Food Bank modal.share.opens_in_new_tab',
  );
});

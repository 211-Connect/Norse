import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { Badge } from '../src/app/(app)/shared/components/ui/badge';
import { Button } from '../src/app/(app)/shared/components/ui/button';

const badge = (tooltip?: string) =>
  renderToStaticMarkup(createElement(Badge, { label: 'Waiver', tooltip }));

const button = (props: { loading?: boolean; disabled?: boolean }) =>
  renderToStaticMarkup(createElement(Button, props, 'Save'));

test('a badge with a tooltip is a keyboard reachable tooltip trigger', () => {
  assert.match(badge('About'), /tabindex="0"/);
  assert.match(badge('About'), /data-state="closed"/);
});

test('a badge without a tooltip is not focusable', () => {
  assert.doesNotMatch(badge(), /tabindex|data-state/);
});

test('a loading button stays disabled when the caller says disabled={false}', () => {
  assert.match(
    button({ loading: true, disabled: false }),
    /<button[^>]* disabled=""/,
  );
});

test('a caller can disable a button that does not load', () => {
  assert.match(button({ disabled: true }), /<button[^>]* disabled=""/);
  assert.doesNotMatch(button({ loading: false }), / disabled=""/);
});

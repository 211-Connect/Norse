import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { parseHtml } from '../src/app/(app)/shared/lib/parse-html';

const render = (html: string) =>
  renderToStaticMarkup(createElement('div', null, parseHtml(html)));

test('a tag-like word that is not a valid tag name renders as text', () => {
  const out = render('Ver <sección> aquí');
  assert.ok(
    out.includes('Ver &lt;sección&gt; aquí') ||
      out.includes('Ver &lt;sección> aquí'),
    out,
  );
});

test('valid tags stay unchanged', () => {
  assert.ok(render('<b>x</b>').includes('<b>x</b>'));
  assert.ok(render('a <seccion>b</seccion>').includes('<seccion>b</seccion>'));
});

test('an unterminated tag with a valid name renders as text', () => {
  assert.doesNotThrow(() => render('a <b'));
  assert.ok(render('a <b').includes('a &lt;b'));
});

test('closing tag, less-than sign and comments do not throw', () => {
  assert.doesNotThrow(() => render('x </sección> <3 you a < b <!-- c --> d'));
});

test('already escaped text is not escaped twice', () => {
  assert.ok(render('&lt;sección&gt;').includes('&lt;sección&gt;'));
});

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  parseAppConfig,
  parseFeatureFlags,
  parseQueryPlaceholder,
} from '../e2e/helpers/live-config';

const page = (flags: string) =>
  `<script>self.__next_f.push([1,"{\\"featureFlags\\":${flags},\\"x\\":1}"])</script>`;

describe('live site config', () => {
  test('reads the flags a site page carries', () => {
    const flags = parseFeatureFlags(
      page('{\\"enableV2Api\\":true,\\"showPrintButton\\":false}'),
    );
    assert.deepEqual(flags, { enableV2Api: true, showPrintButton: false });
  });

  test('a release without the v2 flag has it unset', () => {
    const flags = parseFeatureFlags(page('{\\"showPrintButton\\":true}'));
    assert.equal(flags.enableV2Api, undefined);
  });

  test('a page without the config fails instead of guessing', () => {
    assert.throws(() => parseFeatureFlags('<h1>Busy</h1>'), /featureFlags/);
  });
});

describe('search box placeholder', () => {
  const sitePage = (texts: object) =>
    `<script>self.__next_f.push([1,${JSON.stringify(JSON.stringify({ texts }))}])</script>`;

  test("reads the site's own text, quotes included", () => {
    const text = 'I need help "now"';
    assert.equal(
      parseQueryPlaceholder(sitePage({ queryInputPlaceholder: text })),
      text,
    );
  });

  test('a page without the site texts fails instead of guessing', () => {
    assert.throws(
      () => parseQueryPlaceholder('<h1>Busy</h1>'),
      /No site texts/,
    );
  });

  test('a site without one shows the English default', () => {
    for (const texts of [{}, { queryInputPlaceholder: '$undefined' }]) {
      assert.equal(
        parseQueryPlaceholder(sitePage(texts)),
        'Food, housing, etc...',
      );
    }
  });
});

describe('app config', () => {
  const flightPage = (value: unknown) =>
    `<script>self.__next_f.push([1,${JSON.stringify(JSON.stringify(value))}])</script>`;

  test('keeps quotes and braces inside text values', () => {
    const appConfig = { a: 'say "hi" {x}', nested: { b: 1 } };
    assert.deepEqual(
      parseAppConfig(flightPage({ appConfig, y: 2 })),
      appConfig,
    );
  });

  test('a page without the config fails instead of guessing', () => {
    assert.throws(() => parseAppConfig('<h1>Busy</h1>'), /appConfig/);
  });
});

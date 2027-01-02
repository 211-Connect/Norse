import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  parseFeatureFlags,
  parseHomeAlert,
  parseSafeExit,
  parseQueryPlaceholder,
  parseResultsLimit,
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

describe('site settings the browser tests skip on', () => {
  const sitePage = (config: object) =>
    `<script>self.__next_f.push([1,${JSON.stringify(JSON.stringify({ texts: {}, ...config }))}])</script>`;

  test('Safe Exit is on only where the setting is on', () => {
    const safeExit = (enabled: boolean) => ({
      header: { safeExit: { enabled } },
    });
    assert.equal(parseSafeExit(sitePage(safeExit(true))), true);
    assert.equal(parseSafeExit(sitePage(safeExit(false))), false);
    assert.equal(parseSafeExit(sitePage({ header: {} })), false);
  });

  test('a site has an alert only with one in its settings', () => {
    assert.equal(parseHomeAlert(sitePage({ alerts: [{ text: 'a' }] })), true);
    assert.equal(parseHomeAlert(sitePage({ alerts: [] })), false);
  });

  test('reads how many results a site shows per page', () => {
    const search = { search: { resultsLimit: 25 } };
    assert.equal(parseResultsLimit(sitePage(search)), 25);
    assert.throws(() => parseResultsLimit(sitePage({})), /results limit/);
  });

  test('a page without the site config fails instead of skipping', () => {
    assert.throws(() => parseSafeExit('<h1>Busy</h1>'), /No site config/);
    assert.throws(() => parseHomeAlert('<h1>Busy</h1>'), /No site config/);
  });
});

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { parseAppConfig, parseFeatureFlags } from '../e2e/helpers/live-config';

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

describe('live app config', () => {
  const appConfigPage = (config: string) =>
    `<script>self.__next_f.push([1,"{\\"appConfig\\":${config},\\"x\\":1}"])</script>`;

  test('reads the whole config object a page carries', () => {
    const config = parseAppConfig(
      appConfigPage(
        '{\\"brand\\":{\\"name\\":\\"A } B\\"},\\"contact\\":{\\"number\\":\\"1\\"}}',
      ),
    );
    assert.deepEqual(config, {
      brand: { name: 'A } B' },
      contact: { number: '1' },
    });
  });

  test('a page without the config fails instead of guessing', () => {
    assert.throws(() => parseAppConfig('<h1>Busy</h1>'), /appConfig/);
  });
});

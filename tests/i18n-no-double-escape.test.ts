import assert from 'node:assert/strict';
import { test } from 'node:test';

import initTranslations from '../src/app/(app)/shared/i18n/i18n';

test('an inserted name with & stays as written, React does the escaping', async () => {
  const { t } = await initTranslations(
    'en',
    ['common'],
    ['en'],
    'en',
    undefined,
    { en: { common: { v2_strip_which_help: 'Which {{area}} help?' } } },
  );
  assert.equal(
    t('v2_strip_which_help', { area: 'family & community' }),
    'Which family & community help?',
  );
});

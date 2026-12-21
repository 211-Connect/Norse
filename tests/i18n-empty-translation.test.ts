import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import initTranslations from '../src/app/(app)/shared/i18n/i18n';

// page-home's meta_title is empty in every locale, so the home page falls back to the tenant's own title.
// i18next 27 returns the key for an empty translation unless returnEmptyString is set.
describe('empty translations', () => {
  it('stay empty instead of showing the key', async () => {
    const { t } = await initTranslations(
      'es',
      ['page-home'],
      ['en', 'es'],
      'en',
      undefined,
      {
        en: { 'page-home': { meta_title: '', greeting: 'Hello' } },
        es: { 'page-home': { meta_title: '' } },
      },
    );

    assert.equal(t('meta_title'), '');
    assert.equal(t('greeting'), 'Hello');
  });
});

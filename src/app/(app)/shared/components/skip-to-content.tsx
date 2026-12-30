'use client';

import { useTranslation } from 'react-i18next';

import { MAIN_CONTENT_ID } from '../lib/constants';

export function SkipToContent() {
  const { t } = useTranslation('common');
  return (
    <a
      href={`#${MAIN_CONTENT_ID}`}
      className="bg-background text-foreground focus:ring-ring sr-only z-50 m-3 inline-flex rounded-md px-4 py-2 text-sm font-medium focus:not-sr-only focus:absolute focus:top-0 focus:left-0 focus:ring-2"
    >
      {t('ui.skip_to_content', 'Skip to content')}
    </a>
  );
}

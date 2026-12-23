'use client';

import { useTranslation } from 'react-i18next';

const WHATS_NEW_ITEMS = [
  'best_and_all',
  'blank_search',
  'organization',
  'radius',
  'location_button',
] as const;

export function WhatsNewList() {
  const { t } = useTranslation('page-home');

  return (
    <div className="flex flex-col gap-2">
      <p className="text-lg font-semibold" aria-hidden="true">
        {t('whats_new.title')}
      </p>
      <ul className="flex list-disc flex-col gap-2 pl-5">
        {WHATS_NEW_ITEMS.map((item) => (
          <li key={item}>{t(`whats_new.items.${item}`)}</li>
        ))}
      </ul>
    </div>
  );
}

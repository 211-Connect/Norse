'use client';

import { useTranslation } from 'react-i18next';

import {
  V2_MAX_QUERY_LENGTH,
  V2_QUERY_AT_LIMIT_TEXT,
  V2_QUERY_TOO_LONG_TEXT,
} from '@/app/(app)/features/search/v2/query-length';

export function QueryLengthNote({ value }: { value: string }) {
  const { t } = useTranslation('common');
  if (value.length < V2_MAX_QUERY_LENGTH) return null;
  return (
    <p role="status" className="text-sm font-semibold text-red-700">
      {value.length > V2_MAX_QUERY_LENGTH
        ? t('search.query_too_long', V2_QUERY_TOO_LONG_TEXT)
        : t('search.query_at_limit', V2_QUERY_AT_LIMIT_TEXT)}
    </p>
  );
}

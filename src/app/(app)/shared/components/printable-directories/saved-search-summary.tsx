'use client';

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '../../hooks/use-app-config';
import { savedSearchRows } from '../../utils/savedSearchRows';

type SavedSearchSummaryProps = {
  params: Record<string, unknown>;
  title?: string;
  mark?: (param: string) => ReactNode;
};

export function SavedSearchSummary({
  params,
  title,
  mark,
}: SavedSearchSummaryProps) {
  const { t } = useTranslation('common');
  const appConfig = useAppConfig();
  const rows = savedSearchRows(params, title, appConfig.search.facets);

  return (
    <div className="space-y-1" data-testid="saved-search-summary">
      {rows.length === 0 ? <p className="text-sm">-</p> : null}
      {rows.map(({ key, label, value }) => (
        <p key={key} className="text-sm break-words">
          <span className="font-medium">
            {typeof label === 'string'
              ? t(`printable_directories.save_source.params.${label}`)
              : label.name}
          </span>
          {mark?.(key)}
          {': '}
          {value}
        </p>
      ))}
    </div>
  );
}

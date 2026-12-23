'use client';

import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';

import type { V2Changes } from '../v2/v2-contract';
import {
  ORGANIZATION_NAME_PARAM,
  type OrganizationLine,
} from '../v2/v2-organization-line';

export function OrganizationLineView({
  line,
  onChange,
}: {
  line: OrganizationLine;
  onChange: (changes: V2Changes) => void;
}) {
  const { t } = useTranslation('page-search');
  const values = {
    organization: line.name,
    interpolation: { escapeValue: false },
  };
  const on = line.kind === 'on';
  return (
    <div
      className="flex flex-wrap items-center gap-x-2 text-sm"
      data-testid="organization-line"
    >
      {on && (
        <span role="status">
          {t('organization_showing', {
            ...values,
            defaultValue: 'Showing only results from {{organization}}.',
          })}
        </span>
      )}
      <Button
        type="button"
        variant="link"
        className="h-auto min-h-11 justify-start p-0 text-left whitespace-normal underline md:min-h-9"
        onClick={() =>
          onChange({ [ORGANIZATION_NAME_PARAM]: on ? null : line.name })
        }
        data-testid={on ? 'organization-line-all' : 'organization-line-only'}
      >
        {on
          ? t('organization_all', { defaultValue: 'Show all results' })
          : t('organization_only', {
              ...values,
              defaultValue: 'Show only results for {{organization}}',
            })}
      </Button>
    </div>
  );
}

'use client';

import { SelectField } from '@payloadcms/ui';
import type { SelectFieldClientComponent } from 'payload';
import { useEffect, useMemo, useState } from 'react';

import { useTenantId } from './useTenantId';

/**
 * "Languages for search engines", offering only the locales the tenant has
 * on. A selected locale that was since turned off still shows, so it can be
 * removed. Every locale is offered when the tenant's can't be read.
 */
const IndexedLocalesField: SelectFieldClientComponent = (props) => {
  const { field } = props;
  const tenantId = useTenantId();
  const [enabled, setEnabled] = useState<string[] | null>(null);

  useEffect(() => {
    setEnabled(null);
    if (!tenantId) return;
    let cancelled = false;
    fetch(
      `/api/tenants/${encodeURIComponent(tenantId)}?depth=0&select[enabledLocales]=true`,
      { credentials: 'include' },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = (await response.json()) as { enabledLocales?: string[] };
        if (!cancelled) setEnabled(body.enabledLocales ?? null);
      })
      .catch(() => !cancelled && setEnabled(null));
    return () => {
      cancelled = true;
    };
  }, [tenantId]);

  const tenantField = useMemo(
    () =>
      enabled
        ? {
            ...field,
            options: field.options.filter((option) =>
              enabled.includes(
                typeof option === 'string' ? option : option.value,
              ),
            ),
          }
        : field,
    [field, enabled],
  );

  return <SelectField {...props} field={tenantField} />;
};

export default IndexedLocalesField;

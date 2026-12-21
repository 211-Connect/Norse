'use client';

import { useAuth, useFormFields } from '@payloadcms/ui';
import { useEffect, useState } from 'react';

import type { User } from '@/payload/payload-types';

import { isSuperAdmin, isSupport } from '../../Users/access/roles';
import { useTenantId } from './useTenantId';

import './LandingSummaryCard.css';
import { withOptionalCustomBasePath } from '@/app/(app)/shared/lib/utils';

type Impact = {
  listed: number;
  noindex: number;
  redirect: number;
  uncounted: number;
};

const asMinimum = (value: unknown) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : 0;

/**
 * Under the coverage minimums: how many live pages these values would leave
 * out of search engines or redirect, from the stored counts, as they are
 * typed (docs/landing-pages.md, "Coverage").
 */
const LandingCoverageImpact = () => {
  const tenantId = useTenantId();
  const { user } = useAuth<User>();
  const editable = isSuperAdmin(user ?? null) || isSupport(user ?? null);
  const index = asMinimum(
    useFormFields(([fields]) => fields['landingPages.indexMinResults']?.value),
  );
  const redirect = asMinimum(
    useFormFields(
      ([fields]) => fields['landingPages.redirectMinResults']?.value,
    ),
  );
  const [impact, setImpact] = useState<Impact | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({
        tenantId,
        index: String(index),
        redirect: String(redirect),
      });
      fetch(
        withOptionalCustomBasePath(
          `/api/landing-pages/admin/coverage-impact?${params}`,
        ),
        {
          credentials: 'include',
          signal: controller.signal,
        },
      )
        .then((response) => (response.ok ? response.json() : null))
        .then((body: Impact | null) => setImpact(body))
        .catch(() => undefined);
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [tenantId, index, redirect]);

  const note = editable ? null : (
    <p className="landing-coverage-impact">
      The minimums change what search engines see, so Connect211 sets them. To
      change them, email{' '}
      <a href="mailto:support@connect211.com">support@connect211.com</a>.
    </p>
  );
  if (!impact) return note;
  const total = impact.listed + impact.noindex + impact.redirect;
  return (
    <>
      {note}
      <p className="landing-coverage-impact" role="status">
        With these minimums: {impact.noindex.toLocaleString()} of{' '}
        {total.toLocaleString()} live pages not indexed,{' '}
        {impact.redirect.toLocaleString()} redirect to a bigger area.
        {impact.uncounted > 0 &&
          ` ${impact.uncounted.toLocaleString()} not counted yet count as indexed.`}
      </p>
    </>
  );
};

export default LandingCoverageImpact;

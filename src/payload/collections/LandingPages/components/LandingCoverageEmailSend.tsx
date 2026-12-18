'use client';

import { Button, toast, useFormFields, useFormModified } from '@payloadcms/ui';
import { useState } from 'react';

import { useTenantId } from './useTenantId';

import './LandingSummaryCard.css';
import { withOptionalCustomBasePath } from '@/app/(app)/shared/lib/utils';

/**
 * Sends the coverage email to the saved recipients now, whatever the
 * frequency (docs/landing-pages.md, "Coverage email"). Works from the saved
 * settings, so it waits for unsaved edits to be saved.
 */
const LandingCoverageEmailSend = () => {
  const tenantId = useTenantId();
  const modified = useFormModified();
  // An array field's form value is its row count.
  const recipients = Number(
    useFormFields(
      ([fields]) => fields['landingPages.coverageEmail.recipients']?.value,
    ) ?? 0,
  );
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (!tenantId) return;
    setSending(true);
    try {
      const response = await fetch(
        withOptionalCustomBasePath('/api/landing-pages/admin/coverage-email'),
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tenantId }),
        },
      );
      const body = (await response.json().catch(() => ({}))) as {
        message?: string;
        listed?: number;
        recipients?: number;
      };
      if (!response.ok) {
        throw new Error(body.message ?? `HTTP ${response.status}`);
      }
      toast.success(
        `Report sent to ${body.recipients} ${
          body.recipients === 1 ? 'recipient' : 'recipients'
        }: ${body.listed} ${body.listed === 1 ? 'page' : 'pages'} listed.`,
      );
    } catch (err) {
      toast.error(
        `The report was not sent: ${err instanceof Error ? err.message : 'unknown error'}`,
      );
    } finally {
      setSending(false);
    }
  };

  const hint = modified
    ? 'Save to send the report to these recipients.'
    : recipients === 0
      ? 'Add recipients and save to send the report.'
      : 'Sends the report now, besides the regular schedule.';

  return (
    <div className="landing-coverage-send">
      <Button
        size="small"
        buttonStyle="secondary"
        disabled={sending || modified || recipients === 0}
        onClick={send}
      >
        {sending ? 'Sending…' : 'Send report now'}
      </Button>
      <span className="landing-coverage-send__hint">{hint}</span>
    </div>
  );
};

export default LandingCoverageEmailSend;

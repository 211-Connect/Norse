'use client';

import { Check, Copy } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/app/(app)/shared/components/ui/tooltip';

export function websiteHost(url: string) {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function ActionTooltip({
  text,
  copyValue,
  children,
}: {
  text: string;
  copyValue?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation('common');
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (!copyValue) return;
    try {
      await navigator.clipboard.writeText(copyValue);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <TooltipProvider delayDuration={250}>
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent
          className="flex max-w-72 items-start gap-2"
          data-testid="action-tooltip"
        >
          {copyValue && (
            <button
              type="button"
              onClick={copy}
              aria-label={t('call_to_action.copy', { defaultValue: 'Copy' })}
              data-testid="action-tooltip-copy"
              className="hover:bg-primary-foreground/20 -m-1 shrink-0 rounded p-1"
            >
              {copied ? (
                <Check className="size-3.5" aria-hidden="true" />
              ) : (
                <Copy className="size-3.5" aria-hidden="true" />
              )}
            </button>
          )}
          <span className="break-words">{text}</span>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

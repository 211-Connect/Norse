'use client';

import { Share2 } from 'lucide-react';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { useClipboard } from '@/app/(app)/shared/hooks/use-clipboard';
import { cn } from '@/app/(app)/shared/lib/utils';

export function CardShareButton({
  linkRef,
  name,
  className,
}: {
  linkRef: RefObject<HTMLElement | null>;
  name: string;
  className?: string;
}) {
  const { t } = useTranslation('common');
  const { copied, copy } = useClipboard();

  const share = async () => {
    const url = linkRef.current?.querySelector('a')?.href;
    if (!url) return;
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title: name, url }).catch(() => undefined);
      return;
    }
    await copy(url);
  };

  return (
    <Button
      type="button"
      variant="highlight"
      data-testid="card-share"
      className={cn(className)}
      onClick={share}
    >
      <Share2 className="size-4 shrink-0" aria-hidden="true" />
      <span aria-live="polite">
        {copied
          ? t('call_to_action.link_copied', { defaultValue: 'Link copied' })
          : t('call_to_action.share')}
      </span>
      <span className="sr-only">: {name}</span>
    </Button>
  );
}

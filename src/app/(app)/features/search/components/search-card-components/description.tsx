'use client';

import { useEffect, useRef, useState } from 'react';

import { cn } from '@/app/(app)/shared/lib/utils';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useSignedIn } from '@/app/(app)/shared/context/view-mode-provider';

import { Datum } from '../../../resource/components/datum';
import { useCardOpen, useReportCardMore } from '../../hooks/useCardOpen';
import { useCompactCard } from './compact-card-context';
import { SearchCardComponentProps } from './types';
import { cardDescription } from '@/app/(app)/features/search/utils/card-description';

export function DescriptionComponent({ result }: SearchCardComponentProps) {
  const description = cardDescription(result);
  const compact = useCompactCard();
  const appConfig = useAppConfig();
  const signedIn = useSignedIn();
  const [isCardOpen] = useCardOpen(result._id);
  const v2 = appConfig.featureFlags.enableV2Api;
  const brief = v2 && compact && !signedIn;
  const textSize = v2
    ? cn(
        'text-[0.9625rem]',
        brief && 'text-sm',
        brief && !isCardOpen && 'line-clamp-2',
      )
    : undefined;
  const textRef = useRef<HTMLDivElement>(null);
  const [cutOff, setCutOff] = useState(false);

  useEffect(() => {
    const text = textRef.current;
    if (!compact || !text || isCardOpen) return;
    const clamped = text.querySelector<HTMLElement>('.line-clamp-2') ?? text;
    const measure = () =>
      setCutOff(clamped.scrollHeight > clamped.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(text);
    if (text.firstElementChild) observer.observe(text.firstElementChild);
    return () => observer.disconnect();
  }, [compact, isCardOpen, description, brief]);

  useReportCardMore(result._id, 'description', cutOff);

  if (!description) {
    return null;
  }

  if (!compact)
    return <Datum description={description} descriptionClassName={textSize} />;

  return (
    <div
      ref={textRef}
      data-testid="card-description"
      className={cn(!isCardOpen && !brief && 'line-clamp-2')}
    >
      <Datum
        description={description}
        className="py-0"
        descriptionClassName={textSize}
      />
    </div>
  );
}

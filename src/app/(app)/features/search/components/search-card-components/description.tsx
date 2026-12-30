'use client';

import { useEffect, useRef, useState } from 'react';

import { cardDescription } from '@/app/(app)/features/search/utils/card-description';
import { cn } from '@/app/(app)/shared/lib/utils';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { Datum } from '../../../resource/components/datum';
import { useCardOpen, useReportCardMore } from '../../hooks/useCardOpen';
import { useCompactCard } from './compact-card-context';
import { SearchCardComponentProps } from './types';

export function DescriptionComponent({ result }: SearchCardComponentProps) {
  const description = cardDescription(result);
  const compact = useCompactCard();
  const appConfig = useAppConfig();
  const textSize = appConfig.featureFlags.enableV2Api
    ? 'text-[0.9625rem]'
    : undefined;
  const [isCardOpen] = useCardOpen(result._id);
  const textRef = useRef<HTMLDivElement>(null);
  const [cutOff, setCutOff] = useState(false);

  useEffect(() => {
    const text = textRef.current;
    if (!compact || !text || isCardOpen) return;
    const measure = () => setCutOff(text.scrollHeight > text.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(text);
    if (text.firstElementChild) observer.observe(text.firstElementChild);
    return () => observer.disconnect();
  }, [compact, isCardOpen, description]);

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
      className={cn(!isCardOpen && 'line-clamp-2')}
    >
      <Datum
        description={description}
        className="py-0"
        descriptionClassName={textSize}
      />
    </div>
  );
}

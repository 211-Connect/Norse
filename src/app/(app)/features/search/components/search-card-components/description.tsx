'use client';

import { useEffect, useRef, useState } from 'react';

import { cn } from '@/app/(app)/shared/lib/utils';

import { Datum } from '../../../resource/components/datum';
import { useCardOpen, useReportCardMore } from '../../hooks/useCardOpen';
import { useCompactCard } from './compact-card-context';
import { SearchCardComponentProps } from './types';

export function DescriptionComponent({ result }: SearchCardComponentProps) {
  const description = result?.summary ?? result.description;
  const compact = useCompactCard();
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

  if (!compact) return <Datum description={description} />;

  return (
    <div
      ref={textRef}
      data-testid="card-description"
      className={cn(!isCardOpen && 'line-clamp-2')}
    >
      <Datum description={description} className="py-0" />
    </div>
  );
}

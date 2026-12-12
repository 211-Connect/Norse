'use client';

import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/app/(app)/shared/lib/utils';

import {
  useNeedLabels,
  useV2Navigate,
  useV2Search,
  useV2Url,
} from '../v2/use-v2-search';
import { pickedNeedChips, urgencyTagOf, withoutNeed } from '../v2/v2-contract';

export function PickedNeedsRow({ className }: { className?: string }) {
  const { t } = useTranslation('common');
  const { needs, params } = useV2Url();
  const { data } = useV2Search();
  const labels = useNeedLabels(data);
  const { write } = useV2Navigate();
  const urgency = params.get('urgency');
  const urgencyTag = urgencyTagOf(urgency);
  const tags = [
    ...(urgencyTag
      ? [
          {
            code: urgency!,
            label: t(`v2_urgency_tag_${urgency}`, urgencyTag),
            remove: { urgency: null },
          },
        ]
      : []),
    ...pickedNeedChips(needs, labels).map((chip) => ({
      ...chip,
      remove: withoutNeed(needs, chip.code),
    })),
  ];
  if (tags.length === 0) return null;
  return (
    <ul
      aria-label={t('v2_your_answers', 'Your answers')}
      data-testid="picked-needs"
      className={cn(
        'flex w-full min-w-0 shrink-0 flex-nowrap gap-2 overflow-x-auto py-1 print:hidden',
        className,
      )}
    >
      {tags.map(({ code, label, remove }) => (
        <li
          key={code}
          className="border-primary bg-primary/10 inline-flex shrink-0 items-center gap-1 rounded-full border py-0.5 pr-1 pl-3 text-sm whitespace-nowrap"
        >
          {label}
          <button
            type="button"
            aria-label={`Remove ${label}`}
            data-testid="picked-need-remove"
            className="hover:bg-primary/20 flex size-6 items-center justify-center rounded-full"
            onClick={() => write(remove)}
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

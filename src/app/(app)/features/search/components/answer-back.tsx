'use client';

import { ChevronLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { cn } from '@/app/(app)/shared/lib/utils';

import type { TrailAnswer } from '../v2/v2-contract';

export function BackButton({
  onClick,
  disabled,
  className,
}: {
  onClick: () => void;
  disabled: boolean;
  className?: string;
}) {
  const { t } = useTranslation('common');
  return (
    <Button
      variant="ghost"
      type="button"
      aria-label={t('v2_question_back', 'Back to the previous question')}
      className={cn('size-11 shrink-0 p-0', className)}
      data-testid="question-back"
      disabled={disabled}
      onClick={onClick}
    >
      <ChevronLeft className="size-5" aria-hidden="true" />
    </Button>
  );
}

export function AnswersBox({
  answers,
  canGoBack,
  onBack,
  onClear,
  className,
}: {
  answers: readonly TrailAnswer[];
  canGoBack: boolean;
  onBack: () => void;
  onClear: () => void;
  className?: string;
}) {
  const { t } = useTranslation('common');
  return (
    <div
      className={cn(
        'flex items-start gap-1 rounded-lg border px-2 py-2 md:px-3',
        className,
      )}
      data-testid="answers-box"
    >
      <BackButton disabled={!canGoBack} onClick={onBack} />
      <div className="flex min-w-0 flex-1 flex-col items-start pt-2.5">
        <ul className="flex flex-col gap-1 text-sm font-medium">
          {answers.map((answer, i) => (
            <li key={i} className="break-words">
              {answer.label}
            </li>
          ))}
        </ul>
        <Button
          variant="link"
          type="button"
          className="h-auto min-h-11 px-0 text-sm font-semibold underline"
          data-testid="clear-answers"
          onClick={onClear}
        >
          {t('v2_clear_answers', 'Clear answers')}
        </Button>
      </div>
    </div>
  );
}

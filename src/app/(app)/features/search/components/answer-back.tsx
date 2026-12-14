'use client';

import { ChevronLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { cn } from '@/app/(app)/shared/lib/utils';

export function BackChevron({
  onClick,
  className,
}: {
  onClick: () => void;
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
      onClick={onClick}
    >
      <ChevronLeft className="size-5" aria-hidden="true" />
    </Button>
  );
}

export function AnswersBar({
  onBack,
  onClear,
  className,
}: {
  onBack?: () => void;
  onClear: () => void;
  className?: string;
}) {
  const { t } = useTranslation('common');
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-2 rounded-lg border px-2 py-1 md:px-4',
        className,
      )}
      data-testid="answers-bar"
    >
      {onBack ? <BackChevron onClick={onBack} /> : <span />}
      <Button
        variant="link"
        type="button"
        className="h-auto min-h-11 px-1 text-sm font-semibold underline"
        data-testid="clear-answers"
        onClick={onClear}
      >
        {t('v2_clear_answers', 'Clear answers')}
      </Button>
    </div>
  );
}

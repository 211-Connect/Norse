'use client';

import { CARD_SURFACE } from '@/app/(app)/shared/components/ui/card';
import { ChevronLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { cn } from '@/app/(app)/shared/lib/utils';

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
      className={cn(
        'relative size-5.5 shrink-0 p-0 after:absolute after:-inset-y-[11px] after:-right-1 after:-left-3',
        className,
      )}
      data-testid="question-back"
      disabled={disabled}
      onClick={onClick}
    >
      <ChevronLeft className="size-4" aria-hidden="true" />
    </Button>
  );
}

export function AnswersBox({
  canGoBack,
  onBack,
  onClear,
  className,
}: {
  canGoBack: boolean;
  onBack: () => void;
  onClear: () => void;
  className?: string;
}) {
  const { t } = useTranslation('common');
  return (
    <div
      className={cn(
        CARD_SURFACE,
        'flex items-center gap-2 py-1 pr-2 md:pr-3',
        className,
      )}
      data-testid="answers-box"
    >
      <BackButton disabled={!canGoBack} onClick={onBack} />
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
  );
}

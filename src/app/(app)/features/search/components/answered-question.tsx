'use client';

import { useEffect, useState } from 'react';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { cn } from '@/app/(app)/shared/lib/utils';

import { trackQuestionAnswered } from '../v2/v2-analytics';
import { useCrisis } from '../v2/use-crisis';
import {
  useAnsweredNeedQuestion,
  useV2Navigate,
  useV2Url,
} from '../v2/use-v2-search';
import { cardWording, repickChanges, visibleOptions } from '../v2/v2-contract';
import { PICKED, PickMark } from './search-follow-up';

export function AnsweredQuestion() {
  const question = useAnsweredNeedQuestion();
  const { refine, needs, passedNeeds } = useV2Url();
  const { view } = useCrisis();
  const { write, isPending } = useV2Navigate();
  const [showAll, setShowAll] = useState(false);
  useEffect(() => setShowAll(false), [question?.id]);

  if (!question || refine || view !== 'none') return null;

  const choices = question.options.filter((o) => o.parameter === 'needs');
  const picked = choices.map((o) => o.value).filter((v) => needs.includes(v));
  const { shown, hidden } = visibleOptions(
    question,
    choices,
    showAll || picked.length > 1,
  );
  const toggle = (value: string) => {
    const next = picked.includes(value)
      ? picked.filter((v) => v !== value)
      : [...picked, value];
    trackQuestionAnswered(question, next);
    write(repickChanges(question, next, { needs, passedNeeds }));
  };

  return (
    <section
      aria-labelledby="answered-question-text"
      aria-busy={isPending}
      className="mt-3 flex flex-col gap-2 rounded-lg border bg-white p-3 lg:mt-0 lg:mb-3"
      data-testid="answered-question"
    >
      <h2 id="answered-question-text" className="text-sm font-semibold">
        {cardWording(question).text}
      </h2>
      <div className="flex flex-wrap gap-2">
        {shown.map((option) => {
          const on = picked.includes(option.value);
          return (
            <Button
              key={option.value}
              variant="outline"
              type="button"
              disabled={isPending}
              aria-pressed={on}
              className={cn(
                'h-auto min-h-11 justify-start gap-2 text-left whitespace-normal',
                on && PICKED,
              )}
              onClick={() => toggle(option.value)}
            >
              <PickMark on={on} />
              {option.label}
            </Button>
          );
        })}
        {hidden > 0 && (
          <Button
            variant="link"
            type="button"
            className="h-auto min-h-11 px-1 text-sm font-semibold underline"
            onClick={() => setShowAll(true)}
          >
            Show more ({hidden})
          </Button>
        )}
      </div>
    </section>
  );
}

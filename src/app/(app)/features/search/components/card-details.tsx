'use client';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import type { ResultType } from '@/app/(app)/shared/store/results';

import { useCloseOnClickAway } from '../hooks/useCloseOnClickAway';
import { detailsIdOf } from '../hooks/useCardOpen';
import { SearchCardComponentId } from '../types/card-component-ids';
import {
  getSearchCardComponentById,
  shouldSearchCardComponentRender,
} from './card-component-registry';

const DETAIL_IDS = [
  SearchCardComponentId.DESCRIPTION,
  SearchCardComponentId.CATEGORIES,
  SearchCardComponentId.ELIGIBILITY,
  SearchCardComponentId.HOURS,
  SearchCardComponentId.APPLICATION_PROCESS,
];

export function CardDetails({
  result,
  shownIds,
}: {
  result: ResultType;
  shownIds: string[];
}) {
  const appConfig = useAppConfig();
  const { isOpen, details } = useCloseOnClickAway(result._id);

  if (!isOpen) return null;

  return (
    <div
      ref={details}
      id={detailsIdOf(result._id)}
      data-testid="card-details"
      className="flex flex-col gap-3 print:hidden"
    >
      {DETAIL_IDS.filter(
        (id) =>
          !shownIds.includes(id) &&
          shouldSearchCardComponentRender(id, result, appConfig),
      ).map((id) => {
        const Component = getSearchCardComponentById(id);
        return Component ? <Component key={id} result={result} /> : null;
      })}
    </div>
  );
}

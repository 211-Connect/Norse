'use client';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import type { AppConfig } from '@/types/appConfig';
import type { ResultType } from '@/app/(app)/shared/store/results';

import { useCloseOnClickAway } from '../hooks/useCloseOnClickAway';
import { useCountCardOpen } from '../hooks/useCountCardOpen';
import { detailsIdOf, useReportCardMore } from '../hooks/useCardOpen';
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

export function hiddenDetailIds(
  result: ResultType,
  shownIds: string[],
  appConfig: AppConfig,
) {
  return DETAIL_IDS.filter(
    (id) =>
      !shownIds.includes(id) &&
      shouldSearchCardComponentRender(id, result, appConfig),
  );
}

export function CardDetails({
  result,
  shownIds,
}: {
  result: ResultType;
  shownIds: string[];
}) {
  const appConfig = useAppConfig();
  const { isOpen, details } = useCloseOnClickAway(result._id);
  useCountCardOpen(result, isOpen);

  const hidden = hiddenDetailIds(result, shownIds, appConfig);
  useReportCardMore(result._id, 'details', hidden.length > 0);

  if (!isOpen) return null;

  return (
    <div
      ref={details}
      id={detailsIdOf(result._id)}
      data-testid="card-details"
      className="flex flex-col gap-3 print:hidden"
    >
      {hidden.map((id) => {
        const Component = getSearchCardComponentById(id);
        return Component ? <Component key={id} result={result} /> : null;
      })}
    </div>
  );
}

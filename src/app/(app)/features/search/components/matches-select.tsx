'use client';

import { useTranslation } from 'react-i18next';

import { Label } from '@/app/(app)/shared/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/app/(app)/shared/components/ui/select';
import { TAP_AREA_BELOW_MD_CLASS } from '@/app/(app)/shared/lib/tap-area';
import { cn } from '@/app/(app)/shared/lib/utils';

import { listEntry, menuValue, pickedList } from '../v2/result-lists';
import { useResultLists, useSelectList } from '../v2/use-result-lists';
import { ALL_RESULTS_TAB, type NeedTab } from '../v2/v2-contract';
import { useResultRange } from './result-total';

const TRIGGER_ID = 'matches-select';
const CONTENT_ID = 'matches-select-content';

const PILL_CLASS =
  'border-primary text-primary h-7 w-auto max-w-full min-w-0 gap-1 rounded-full border bg-white px-2.5 text-xs font-medium max-md:px-2';

export function MatchesSelect({
  tabs,
  active,
  onSelect,
}: {
  tabs: readonly NeedTab[];
  active: string;
  onSelect: (key: string) => void;
}) {
  const { t } = useTranslation('page-search');
  const label = t('matches_label', 'Matches');
  const selected = tabs.find((tab) => tab.key === active);
  const { total, totalText, allResultsText } = useResultRange();
  const lists = useResultLists();
  const selectList = useSelectList(lists?.open ?? null);
  if (total <= 0) return null;
  const listNames = {
    best: t('need_tabs_best', { defaultValue: 'Best' }),
    all: t('need_tabs_all', { defaultValue: 'All results' }),
  };
  const name =
    lists && active === ALL_RESULTS_TAB
      ? listNames[lists.open]
      : (selected?.label ?? listNames.all);
  const needTabs = lists
    ? tabs.filter((tab) => tab.key !== ALL_RESULTS_TAB)
    : tabs;
  const prefix = (
    <span className="shrink-0 max-md:sr-only" aria-hidden="true">
      {label}:
    </span>
  );
  const summary = (
    <span className="flex min-w-0 items-center gap-1 whitespace-nowrap">
      <span className="truncate">{name}</span>
      <span className="shrink-0" aria-hidden="true">
        · {totalText}
      </span>
      <span className="sr-only">
        {t('matches_count', {
          count: total,
          formatted: totalText,
          defaultValue: '{{formatted}} results',
        })}
      </span>
    </span>
  );
  if (!lists && tabs.length < 2) {
    return (
      <div className="flex min-w-0 flex-1" data-testid="matches-select">
        <p className="text-foreground min-w-0 truncate text-xs font-medium">
          {name}: {totalText}
        </p>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-1" data-testid="matches-select">
      <Select
        a11yLabel={
          <Label htmlFor={TRIGGER_ID} className="sr-only">
            {label}
          </Label>
        }
        contentId={CONTENT_ID}
        onValueChange={(value) => {
          const list = pickedList(value);
          if (list) selectList(list);
          else onSelect(value);
        }}
        value={menuValue(lists?.open ?? null, active)}
      >
        <SelectTrigger
          id={TRIGGER_ID}
          className={cn(PILL_CLASS, TAP_AREA_BELOW_MD_CLASS)}
        >
          {prefix}
          <SelectValue>{summary}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {lists &&
            (['best', 'all'] as const).map((list) => (
              <SelectItem key={list} value={listEntry(list)}>
                {listNames[list]}
                {lists.counts[list] !== null && ` (${lists.counts[list]})`}
              </SelectItem>
            ))}
          {needTabs.map((tab) => (
            <SelectItem key={tab.key} value={tab.key}>
              {tab.label} (
              {tab.key === ALL_RESULTS_TAB ? allResultsText : tab.count})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

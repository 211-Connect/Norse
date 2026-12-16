'use client';

import { useAtomValue } from 'jotai';
import dynamic from 'next/dynamic';
import { type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import {
  needTabsAtom,
  needTabsFor,
  searchWithoutTab,
  useSelectNeedTab,
} from '../v2/need-tab-state';
import { toolbarHostAtom } from '../v2/desktop-slots';
import { useV2Url } from '../v2/use-v2-search';
import { useTabScrollMemory } from '../v2/use-tab-scroll-memory';
import { RESULTS_BAR_BOTTOM_VAR } from '../v2/results-bar-offset';
import { MatchesSelect } from './matches-select';
import { NeedTabsFailedNotice } from './need-tabs-failed-notice';
import { ToolbarFilterButton } from './toolbar-filter-button';

const ResultsSortV2 = dynamic(() =>
  import('./results-sort-v2').then((m) => m.ResultsSortV2),
);

const BAR_RAISE_PX = 10;

export function ResultsToolbarV2({ tools }: { tools: ReactNode }) {
  const { params } = useV2Url();
  const { tabs, active, failed } = needTabsFor(
    useAtomValue(needTabsAtom),
    searchWithoutTab(params.toString()),
  );
  const selectTab = useSelectNeedTab();
  const host = useAtomValue(toolbarHostAtom);
  useTabScrollMemory();
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = barRef.current;
    const scroller = bar?.closest<HTMLElement>('#search-container');
    if (!bar || !scroller) return;
    const publish = () =>
      scroller.style.setProperty(
        RESULTS_BAR_BOTTOM_VAR,
        `${bar.offsetHeight - BAR_RAISE_PX}px`,
      );
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(bar);
    return () => {
      observer.disconnect();
      scroller.style.removeProperty(RESULTS_BAR_BOTTOM_VAR);
    };
  }, [host]);
  const matches = tabs.length > 0 && (
    <MatchesSelect tabs={tabs} active={active} onSelect={selectTab} />
  );
  if (host) {
    return createPortal(
      <div
        className="flex min-w-0 flex-wrap items-center gap-2"
        data-testid="results-bar"
      >
        <NeedTabsFailedNotice failed={failed === true} />
        {matches && <div className="flex min-w-0">{matches}</div>}
        <ToolbarFilterButton labelled />
        <div className="ml-auto flex shrink-0 items-center gap-2">{tools}</div>
      </div>,
      host,
    );
  }
  return (
    <div
      ref={barRef}
      data-sticky-top
      className="bg-background isolate before:absolute before:inset-0 before:-z-10 before:bg-primary/5 after:absolute after:inset-0 after:-z-10 after:bg-muted/40 -mx-2.5 flex min-w-0 flex-col gap-2 relative border-b px-2.5 py-1.5 shadow-sm md:hidden lg:sticky lg:-top-2.5 lg:-mt-2.5 lg:z-20"
      data-testid="results-bar"
    >
      <NeedTabsFailedNotice failed={failed === true} />
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
        <ResultsSortV2 />
        {matches}
        <span
          className="bg-control-border h-5 w-px shrink-0 md:hidden"
          aria-hidden="true"
        />
        <ToolbarFilterButton />
        <div className="ml-auto flex shrink-0 items-center gap-1.5 md:gap-2">
          {tools}
        </div>
      </div>
    </div>
  );
}

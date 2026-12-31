'use client';

import { useAtomValue } from 'jotai';
import { type MouseEvent, type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import {
  needTabsAtom,
  needTabsFor,
  searchWithoutTab,
  useSelectNeedTab,
} from '../v2/need-tab-state';
import { buttonVariants } from '@/app/(app)/shared/components/ui/button';
import {
  HIDDEN_UNDER_A_PANEL,
  QUICK_EXIT_CLASSNAME,
  SafeExitLink,
} from '@/app/(app)/shared/components/safe-exit-link';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { cn } from '@/app/(app)/shared/lib/utils';
import { SEARCH_INPUT_ID } from '@/app/(app)/shared/lib/constants';
import { menuToolsHostAtom } from '@/app/(app)/shared/store/dialogs';
import { toolbarHostAtom } from '../v2/desktop-slots';
import { useV2Url } from '../v2/use-v2-search';
import { useTabScrollMemory } from '../v2/use-tab-scroll-memory';
import { RESULTS_BAR_BOTTOM_VAR } from '../v2/results-bar-offset';
import { MatchesSelect } from './matches-select';
import { NeedTabsFailedNotice } from './need-tabs-failed-notice';
import { ResultsSortV2 } from './results-sort-v2';
import { ToolbarFilterButton } from './toolbar-filter-button';

const BAR_RAISE_PX = 10;
const NEXT_STEPS =
  '[&_button]:!h-9 [&_button]:!rounded-full [&_button]:!border [&_button]:!border-primary [&_button]:!px-3 [&_button]:!text-sm [&_button]:!text-primary';

const keepBoxFocusUntilClick = (event: MouseEvent<HTMLElement>) => {
  if (
    document.activeElement?.id === SEARCH_INPUT_ID &&
    event.currentTarget.contains(event.target as Node)
  ) {
    event.preventDefault();
  }
};

export function ResultsToolbarV2({ tools }: { tools: ReactNode }) {
  const { params } = useV2Url();
  const { tabs, active, failed } = needTabsFor(
    useAtomValue(needTabsAtom),
    searchWithoutTab(params.toString()),
  );
  const selectTab = useSelectNeedTab();
  const host = useAtomValue(toolbarHostAtom);
  const menuHost = useAtomValue(menuToolsHostAtom);
  useTabScrollMemory();
  const { safeExit, position } = useAppConfig().header;
  const exitTakesToolsPlace = safeExit?.enabled && position === 'sticky';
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
  const matches = (
    <MatchesSelect tabs={tabs} active={active} onSelect={selectTab} />
  );
  const menuTools = menuHost && createPortal(tools, menuHost);
  if (host) {
    const bar = createPortal(
      <div
        className="flex min-w-0 flex-wrap items-center gap-2 md:max-lg:group-data-compact/toolbar:flex-nowrap xl:group-has-[#search-input:focus]/view:flex-nowrap xl:group-has-[#search-input:focus]/view:items-start"
        data-testid="results-bar"
        onMouseDown={keepBoxFocusUntilClick}
        data-collapse-on-click
      >
        <div
          className={cn(
            'contents xl:group-has-[#search-input:focus]/view:flex xl:group-has-[#search-input:focus]/view:min-w-0 xl:group-has-[#search-input:focus]/view:flex-wrap xl:group-has-[#search-input:focus]/view:items-center xl:group-has-[#search-input:focus]/view:gap-2',
            NEXT_STEPS,
          )}
        >
          <NeedTabsFailedNotice failed={failed === true} />
          <div className="flex min-w-0 [&>div]:flex-none">{matches}</div>
          <div className="contents group-data-[view=expert]/view:hidden">
            <ResultsSortV2 />
          </div>
          <ToolbarFilterButton labelled filterOnly />
        </div>
        <div className="contents xl:group-has-[#search-input:focus]/view:-ml-2 xl:group-has-[#search-input:focus]/view:flex xl:group-has-[#search-input:focus]/view:h-9 xl:group-has-[#search-input:focus]/view:min-w-0 xl:group-has-[#search-input:focus]/view:flex-1 xl:group-has-[#search-input:focus]/view:flex-wrap xl:group-has-[#search-input:focus]/view:gap-y-3 xl:group-has-[#search-input:focus]/view:overflow-clip xl:group-has-[#search-input:focus]/view:[overflow-clip-margin:4px]">
          <span
            className="hidden h-9 w-px xl:group-has-[#search-input:focus]/view:block"
            aria-hidden="true"
          />
          {exitTakesToolsPlace && (
            <SafeExitLink
              className={cn(
                buttonVariants({ variant: 'outline' }),
                'ml-3 hidden h-9 shrink-0 items-center gap-1 lg:max-xl:[html[data-header-leaving]_&]:flex',
                QUICK_EXIT_CLASSNAME,
                HIDDEN_UNDER_A_PANEL,
              )}
              testId="quick-exit-toolbar"
            />
          )}
          <div
            className={cn(
              'ml-3 flex shrink-0 items-center gap-2 md:max-lg:group-data-compact/toolbar:hidden lg:max-xl:group-has-[#search-input:focus]/view:invisible',
              exitTakesToolsPlace &&
                'lg:max-xl:[html[data-header-leaving]_&]:hidden',
            )}
            data-testid="toolbar-tools"
          >
            {tools}
          </div>
        </div>
      </div>,
      host,
    );
    return (
      <>
        {bar}
        {menuTools}
      </>
    );
  }
  return (
    <div
      ref={barRef}
      data-sticky-top
      className="bg-background isolate before:absolute before:inset-0 before:-z-10 before:bg-primary/5 after:absolute after:inset-0 after:-z-10 after:bg-muted/40 -mx-2.5 flex min-w-0 flex-col gap-2 relative border-b px-2.5 py-1.5 shadow-sm md:hidden lg:sticky lg:-top-2.5 lg:-mt-2.5 lg:z-30"
      data-testid="results-bar"
    >
      <NeedTabsFailedNotice failed={failed === true} />
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
        <div className="flex min-w-0 flex-1">{matches}</div>
        <ToolbarFilterButton labelled />
      </div>
      {menuTools}
    </div>
  );
}

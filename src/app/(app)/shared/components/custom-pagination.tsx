'use client';

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DoubleArrowLeftIcon,
} from '@radix-ui/react-icons';
import { type ReactNode, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { useClientSearchParams } from '../hooks/use-client-search-params';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from './ui/pagination';

const DOTS = 'dots';

function range(start: number, end: number) {
  const length = end - start + 1;
  return Array.from({ length }, (_, index) => index + start);
}

function PageStepper({
  activePage,
  total,
  hrefFor,
  onPageClick,
  label: rangeLabel,
  showFirstPage,
}: {
  label?: ReactNode;
  showFirstPage?: boolean;
  activePage: number;
  total: number;
  hrefFor: (page: number) => string;
  onPageClick: (page: number) => React.MouseEventHandler<HTMLAnchorElement>;
}) {
  const { t } = useTranslation('page-search');
  const arrow = (page: number, label: string, Icon: typeof ChevronLeftIcon) =>
    page < 1 || page > total ? (
      <span className="text-muted-foreground/40 flex size-11 items-center justify-center">
        <Icon className="size-4" aria-hidden />
      </span>
    ) : (
      <PaginationLink
        href={hrefFor(page)}
        prefetch={false}
        aria-label={label}
        className="size-11"
        variant="ghost"
        onClick={onPageClick(page)}
      >
        <Icon className="size-4" />
      </PaginationLink>
    );

  return (
    <nav
      aria-label={t('pages_top', { defaultValue: 'Pages' })}
      className="flex items-center whitespace-nowrap text-sm"
      data-testid="page-stepper"
    >
      {showFirstPage &&
        activePage > 1 &&
        arrow(
          1,
          t('first_page', { defaultValue: 'Go to first page' }),
          DoubleArrowLeftIcon,
        )}
      {arrow(
        activePage - 1,
        t('common:ui.previous_page', 'Go to previous page'),
        ChevronLeftIcon,
      )}
      {rangeLabel}
      {arrow(
        activePage + 1,
        t('common:ui.next_page', 'Go to next page'),
        ChevronRightIcon,
      )}
    </nav>
  );
}

interface CustomPaginationProps {
  total: number;
  siblings: number;
  boundaries: number;
  activePage: number;
  totalResults: number;
  onPageChange?: (page: number) => void;
  /** Called with the clicked page link just before it navigates (not with `onPageChange`). */
  onNavigate?: (link: HTMLAnchorElement) => void;
  focusTargetId?: string;
  compact?: boolean;
  stepperLabel?: ReactNode;
  showFirstPage?: boolean;
}

export function CustomPagination({
  total,
  siblings,
  boundaries,
  activePage,
  totalResults,
  onPageChange,
  onNavigate,
  focusTargetId,
  compact,
  stepperLabel,
  showFirstPage,
}: CustomPaginationProps) {
  const { t } = useTranslation('page-search');
  const { stringifiedSearchParams, stringifySearchParams } =
    useClientSearchParams();

  const queueFocus = useCallback((targetId?: string) => {
    if (typeof window === 'undefined' || !targetId) return;
    window.sessionStorage.setItem('pending-search-focus-target', targetId);
  }, []);

  const createPageHref = useCallback(
    (page: number) => {
      const newSearchParams = new URLSearchParams(stringifiedSearchParams);
      newSearchParams.set('page', page.toString());
      return stringifySearchParams(newSearchParams);
    },
    [stringifiedSearchParams, stringifySearchParams],
  );

  const changePage = useCallback(
    (newPage: number) => {
      if (onPageChange) {
        onPageChange(newPage);
      }
    },
    [onPageChange],
  );

  const getPagination = useCallback(() => {
    const _total = Math.max(Math.trunc(total), 0);

    const totalPageNumbers = siblings * 2 + 3 + boundaries * 2;
    if (totalPageNumbers >= _total) {
      return range(1, _total);
    }

    const leftSiblingIndex = Math.max(activePage - siblings, boundaries);
    const rightSiblingIndex = Math.min(
      activePage + siblings,
      _total - boundaries,
    );

    const shouldShowLeftDots = leftSiblingIndex > boundaries + 2;
    const shouldShowRightDots = rightSiblingIndex < _total - (boundaries + 1);

    if (!shouldShowLeftDots && shouldShowRightDots) {
      const leftItemCount = siblings * 2 + boundaries + 2;
      return [
        ...range(1, leftItemCount),
        DOTS,
        ...range(_total - (boundaries - 1), _total),
      ];
    }

    if (shouldShowLeftDots && !shouldShowRightDots) {
      const rightItemCount = boundaries + 1 + 2 * siblings;
      return [
        ...range(1, boundaries),
        DOTS,
        ...range(_total - rightItemCount, _total),
      ];
    }

    return [
      ...range(1, boundaries),
      DOTS,
      ...range(leftSiblingIndex, rightSiblingIndex),
      DOTS,
      ...range(_total - boundaries + 1, _total),
    ];
  }, [total, activePage, boundaries, siblings]);

  const onPageClick =
    (page: number) => (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (onPageChange) {
        e.preventDefault();
        changePage(page);
        return;
      }

      if (page !== activePage) onNavigate?.(e.currentTarget);
      queueFocus(focusTargetId);
    };

  if (compact && total > 1) {
    return (
      <PageStepper
        activePage={activePage}
        total={total}
        hrefFor={createPageHref}
        onPageClick={onPageClick}
        label={stepperLabel}
        showFirstPage={showFirstPage}
      />
    );
  }

  return (
    total > 1 && (
      <Pagination>
        <PaginationContent className="flex-wrap justify-center">
          {showFirstPage && activePage > 1 && (
            <PaginationItem>
              <PaginationLink
                href={createPageHref(1)}
                prefetch={false}
                aria-label={t('first_page', {
                  defaultValue: 'Go to first page',
                })}
                className="h-[30px] px-2"
                onClick={onPageClick(1)}
                data-testid="first-page"
              >
                {t('first_page_short', { defaultValue: 'First page' })}
              </PaginationLink>
            </PaginationItem>
          )}
          {activePage > 1 && (
            <PaginationItem>
              <PaginationPrevious
                href={createPageHref(activePage - 1)}
                prefetch={false}
                onClick={onPageClick(activePage - 1)}
              />
            </PaginationItem>
          )}

          {getPagination()?.map((val, idx) => {
            if (val === DOTS) {
              return (
                <PaginationItem key={idx}>
                  <PaginationEllipsis />
                </PaginationItem>
              );
            }

            return (
              <PaginationItem key={idx}>
                <PaginationLink
                  className="h-[30px] w-[36px]"
                  href={createPageHref(Number(val))}
                  prefetch={false}
                  aria-label={
                    val === activePage
                      ? t('page_label_current', {
                          defaultValue: 'Page {{page}}, current page',
                          page: val,
                        })
                      : t('page_go', {
                          defaultValue: 'Go to page {{page}}',
                          page: val,
                        })
                  }
                  onClick={onPageClick(Number(val))}
                  isActive={val === activePage}
                >
                  {val}
                </PaginationLink>
              </PaginationItem>
            );
          })}

          {totalResults > 0 && activePage !== total && (
            <PaginationItem>
              <PaginationNext
                href={createPageHref(activePage + 1)}
                prefetch={false}
                onClick={onPageClick(activePage + 1)}
              />
            </PaginationItem>
          )}
        </PaginationContent>
      </Pagination>
    )
  );
}

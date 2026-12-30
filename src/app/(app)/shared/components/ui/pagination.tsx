'use client';

import { useTranslation } from 'react-i18next';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DotsHorizontalIcon,
} from '@radix-ui/react-icons';
import { forwardRef } from 'react';

import { cn } from '../../lib/utils';
import { Link } from '../link';
import { ButtonProps, buttonVariants } from './button';

const Pagination = ({ className, ...props }: React.ComponentProps<'nav'>) => {
  const { t } = useTranslation('common');
  return (
    <nav
      role="navigation"
      aria-label={t('ui.pagination', 'Pagination')}
      data-testid="pagination"
      className={cn('mx-auto flex w-full justify-center', className)}
      {...props}
    />
  );
};
Pagination.displayName = 'Pagination';

const PaginationContent = forwardRef<
  HTMLUListElement,
  React.ComponentProps<'ul'>
>(({ className, ...props }, ref) => (
  <ul
    ref={ref}
    className={cn('flex flex-row items-center gap-1', className)}
    {...props}
  />
));
PaginationContent.displayName = 'PaginationContent';

const PaginationItem = forwardRef<HTMLLIElement, React.ComponentProps<'li'>>(
  ({ className, ...props }, ref) => (
    <li ref={ref} className={cn('', className)} {...props} />
  ),
);
PaginationItem.displayName = 'PaginationItem';

type PaginationLinkProps = {
  isActive?: boolean;
} & Pick<ButtonProps, 'variant' | 'size'> &
  Omit<React.ComponentProps<typeof Link>, 'variant' | 'size'>;

const PaginationLink = ({
  className,
  isActive,
  size = 'icon',
  variant,
  href,
  ...props
}: PaginationLinkProps) => (
  <Link
    href={href || '#'}
    aria-current={isActive ? 'page' : undefined}
    className={cn(
      buttonVariants({
        variant: variant || 'outline',
        size,
      }),
      'border-primary text-primary rounded-[5px] text-xs',
      isActive && 'bg-background-highlight',
      className,
    )}
    {...props}
  />
);
PaginationLink.displayName = 'PaginationLink';

const PaginationPrevious = ({
  className,
  ...props
}: React.ComponentProps<typeof PaginationLink>) => {
  const { t } = useTranslation('common');
  return (
    <PaginationLink
      aria-label={t('ui.previous_page', 'Go to previous page')}
      size="default"
      variant="ghost"
      className={cn('gap-1 pl-2.5', className)}
      {...props}
    >
      <ChevronLeftIcon className="h-4 w-4" />
      <span>{t('ui.previous', 'Previous')}</span>
    </PaginationLink>
  );
};
PaginationPrevious.displayName = 'PaginationPrevious';

const PaginationNext = ({
  className,
  ...props
}: React.ComponentProps<typeof PaginationLink>) => {
  const { t } = useTranslation('common');
  return (
    <PaginationLink
      aria-label={t('ui.next_page', 'Go to next page')}
      data-testid="pagination-next"
      size="default"
      variant="ghost"
      className={cn('gap-1 pr-2.5', className)}
      {...props}
    >
      <span>{t('ui.next', 'Next')}</span>
      <ChevronRightIcon className="h-4 w-4" />
    </PaginationLink>
  );
};
PaginationNext.displayName = 'PaginationNext';

const PaginationEllipsis = ({
  className,
  ...props
}: React.ComponentProps<'span'>) => {
  const { t } = useTranslation('common');
  return (
    <span
      aria-hidden
      className={cn('flex h-9 w-9 items-center justify-center', className)}
      {...props}
    >
      <DotsHorizontalIcon className="h-4 w-4" />
      <span className="sr-only">{t('ui.more_pages', 'More pages')}</span>
    </span>
  );
};
PaginationEllipsis.displayName = 'PaginationEllipsis';

export {
  Pagination,
  PaginationContent,
  PaginationLink,
  PaginationItem,
  PaginationPrevious,
  PaginationNext,
  PaginationEllipsis,
};

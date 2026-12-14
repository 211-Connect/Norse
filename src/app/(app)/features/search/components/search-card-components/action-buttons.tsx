'use client';

import { useAtomValue } from 'jotai';
import type { ReactNode } from 'react';
import { Globe, LinkIcon, Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { GetDirectionsButton } from '@/app/(app)/shared/components/get-directions-button';
import { Link } from '@/app/(app)/shared/components/link';
import { ReferralButton } from '@/app/(app)/shared/components/referral-button';
import { buttonVariants } from '@/app/(app)/shared/components/ui/button';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import {
  AnalyticsEvent,
  AnalyticsTools,
  setPendingResourceEntry,
  trackEvent,
} from '@/app/(app)/shared/lib/analytics';
import { cn } from '@/app/(app)/shared/lib/utils';
import {
  formatPhoneNumber,
  getPhoneHref,
} from '@/app/(app)/shared/utils/phone';
import { searchCoordinatesAtom } from '@/app/(app)/shared/store/search';

import { ActionTooltip, websiteHost } from './action-tooltip';
import { useResultNavFromClick } from '../../hooks/useNavFrom';
import { addressLineSaysVirtual } from '../../utils/virtual';
import { roundedMilesText } from '../../utils/fold-miles';
import { useCompactCard } from './compact-card-context';
import { useResourceCardEntry } from './use-resource-card-entry';
import { SearchCardComponentProps } from './types';

const FULL_ROW_COLUMNS = 'grid-cols-3';
const COMPACT_COLUMNS = [
  'grid-cols-1',
  'grid-cols-2',
  'grid-cols-3',
  'grid-cols-4',
] as const;
const STACK_ON_NARROW_CARD =
  '@max-md:grid-cols-2 @max-md:[&>*:last-child:nth-child(odd)]:col-span-2';

const toColumns = (
  result: { phone?: string | null; website?: string | null },
  compact: boolean,
  repeatsAddress: boolean,
) =>
  compact
    ? COMPACT_COLUMNS[
        Number(Boolean(result.phone)) +
          Number(Boolean(result.website)) +
          Number(!repeatsAddress)
      ]
    : FULL_ROW_COLUMNS;

export function ActionButtonsComponent({
  result,
  distance,
  showsAddress,
}: SearchCardComponentProps) {
  const compact = useCompactCard();
  const repeatsAddress =
    compact && addressLineSaysVirtual(result, showsAddress);
  const { t } = useTranslation('common');
  const appConfig = useAppConfig();
  const searchCoords = useAtomValue(searchCoordinatesAtom);
  const entry = useResourceCardEntry();
  const setNavFrom = useResultNavFromClick(result);
  const viewDetailsText =
    appConfig.search.texts?.viewDetailsText || t('call_to_action.view_details');
  const viewDetailsButtonVariant =
    appConfig.search.texts?.viewDetailsButtonVariant ?? 'ghost';

  const roundedDistance = roundedMilesText(distance);

  const detailsLink = (
    <Link
      className={cn(
        compact ? 'min-h-8 w-full gap-1 px-1 py-2' : 'flex-1 gap-1',
        'text-primary',
        buttonVariants({
          variant: compact ? 'highlight' : viewDetailsButtonVariant,
        }),
      )}
      href={`/search/${result.id}`}
      onClick={(event) => {
        setNavFrom(event);
        setPendingResourceEntry(result.id, entry);
        trackEvent(AnalyticsEvent.ResourceDetailsClick, AnalyticsTools.Matomo, {
          resourceId: String(result.id),
          entry,
        });
      }}
      aria-label={`${viewDetailsText}: ${result.name}`}
      prefetch={false}
    >
      {viewDetailsText}
    </Link>
  );

  const withTooltip = (text: string, node: ReactNode, copyValue?: string) =>
    compact ? (
      <ActionTooltip text={text} copyValue={copyValue}>
        {node}
      </ActionTooltip>
    ) : (
      node
    );

  const seeMore = withTooltip(
    t('call_to_action.view_details_tooltip', {
      name: result.name,
      defaultValue: 'See the full details of {{name}}',
    }),
    detailsLink,
  );

  return (
    <div className="@container flex flex-col gap-2 print:hidden">
      <div
        className={cn(
          'grid w-full gap-2',
          toColumns(result, compact, repeatsAddress),
          compact && STACK_ON_NARROW_CARD,
        )}
      >
        {compact && !result.phone ? null : result.phone ? (
          withTooltip(
            t('call_to_action.call_tooltip', {
              number: formatPhoneNumber(result.phone),
              defaultValue: 'Call {{number}}',
            }),
            <ReferralButton
              asChild
              className="w-full gap-1 overflow-hidden"
              size="sm"
              referralType="call_referral"
              resourceId={result.id}
              resourceData={result}
              variant="highlight"
            >
              <Link
                href={getPhoneHref(result.phone)}
                aria-label={`${t('call_to_action.call')} ${result.name}`}
                prefetch={false}
              >
                <Phone className="size-4" />{' '}
                <span className="truncate"> {t('call_to_action.call')} </span>
              </Link>
            </ReferralButton>,
            formatPhoneNumber(result.phone),
          )
        ) : (
          <ReferralButton
            className="w-full gap-1 overflow-hidden"
            size="sm"
            disabled
            referralType="call_referral"
            resourceId={result.id}
            resourceData={result}
            variant="highlight"
          >
            <Phone className="size-4" />{' '}
            <span className="truncate"> {t('call_to_action.call')} </span>
          </ReferralButton>
        )}

        {compact && !result.website ? null : result.website ? (
          withTooltip(
            t('call_to_action.website_tooltip', {
              site: websiteHost(result.website),
              defaultValue: 'Open {{site}}',
            }),
            <ReferralButton
              asChild
              onClick={() =>
                trackEvent(
                  AnalyticsEvent.WebsiteButtonClick,
                  AnalyticsTools.Matomo,
                  {
                    resourceId: String(result.id),
                  },
                )
              }
              className="w-full gap-1 overflow-hidden"
              referralType="website_referral"
              size="sm"
              resourceId={result.id}
              resourceData={result}
              variant="highlight"
            >
              <Link
                href={result.website}
                aria-label={`${t('call_to_action.view_website')} ${result.name}`}
                prefetch={false}
              >
                <LinkIcon className="size-4" />{' '}
                <span className="truncate">
                  {t('call_to_action.view_website')}
                </span>
              </Link>
            </ReferralButton>,
            result.website,
          )
        ) : (
          <ReferralButton
            className="w-full gap-1 overflow-hidden"
            referralType="website_referral"
            size="sm"
            resourceId={result.id}
            resourceData={result}
            disabled
            variant="highlight"
          >
            <LinkIcon className="size-4" />{' '}
            <span className="truncate">{t('call_to_action.view_website')}</span>
          </ReferralButton>
        )}

        {repeatsAddress ? null : compact && result.virtual ? (
          <div
            className="border-primary/60 text-primary flex min-h-8 items-center justify-center gap-1 rounded-md border border-dashed px-1 py-2 text-xs"
            data-testid="virtual-service"
          >
            <Globe className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {t('search.virtual', { defaultValue: 'Virtual' })}
            </span>
          </div>
        ) : (
          <GetDirectionsButton
            className={cn('min-h-8 py-2 whitespace-normal', compact && 'px-1')}
            data={result}
            coords={searchCoords}
            tooltip={
              compact
                ? [
                    t('call_to_action.directions_tooltip', {
                      address: result.address,
                      defaultValue: 'Directions to {{address}}',
                    }),
                    distance,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : undefined
            }
            tooltipCopy={compact ? result.address : undefined}
            distance={compact ? roundedDistance : undefined}
          />
        )}
        {compact && seeMore}
      </div>

      {!compact && (
        <div className="flex w-full items-center gap-2">{detailsLink}</div>
      )}
    </div>
  );
}

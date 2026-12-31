'use client';

import { useAtomValue } from 'jotai';
import type { ReactNode } from 'react';
import { LinkIcon, Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { GetDirectionsButton } from '@/app/(app)/shared/components/get-directions-button';
import { Link } from '@/app/(app)/shared/components/link';
import { ReferralButton } from '@/app/(app)/shared/components/referral-button';
import { buttonVariants } from '@/app/(app)/shared/components/ui/button';
import { Separator } from '@/app/(app)/shared/components/ui/separator';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import {
  AnalyticsEvent,
  AnalyticsTools,
  trackEvent,
} from '@/app/(app)/shared/lib/analytics';
import { cn } from '@/app/(app)/shared/lib/utils';
import {
  formatPhoneNumber,
  getPhoneHref,
} from '@/app/(app)/shared/utils/phone';
import { searchCoordinatesAtom } from '@/app/(app)/shared/store/search';

import { useOptionalSearchResults } from '../../context/search-results-context';
import { roundedMilesText } from '../../utils/fold-miles';
import { ActionTooltip, websiteHost } from './action-tooltip';
import { useCompactCard } from './compact-card-context';
import { CardOpenButton } from './card-open-button';
import { DetailsLink } from './details-link';
import { SearchCardComponentProps } from './types';
import { useListingAnalytics } from '@/app/(app)/shared/context/listing-analytics-context';

/** One per row until the card itself (not the screen) has room for three. */
const FULL_ROW_COLUMNS = 'grid-cols-1 @xs:grid-cols-3';
const COMPACT_COLUMNS = [
  'grid-cols-1',
  'grid-cols-2',
  'grid-cols-3',
  'grid-cols-4',
] as const;
const STACK_ON_NARROW_CARD =
  '@max-md:grid-cols-2 @max-md:[&>*:last-child:nth-child(odd)]:col-span-2';

const toColumns = (
  result: {
    phone?: string | null;
    website?: string | null;
    virtual?: boolean | null;
  },
  compact: boolean,
) =>
  compact
    ? COMPACT_COLUMNS[
        Number(Boolean(result.phone)) +
          Number(Boolean(result.website)) +
          Number(!result.virtual)
      ]
    : FULL_ROW_COLUMNS;

export function ActionButtonsComponent({
  result,
  distance,
}: SearchCardComponentProps) {
  const { click: trackListingClick } = useListingAnalytics();
  const compact = useCompactCard();
  const { t } = useTranslation('common');
  const appConfig = useAppConfig();
  const pickedCoords = useAtomValue(searchCoordinatesAtom);
  const typedAddress = useOptionalSearchResults()?.typedAddress;
  const searchCoords = typedAddress?.point ?? pickedCoords;
  const viewDetailsButtonVariant =
    appConfig.search.texts?.viewDetailsButtonVariant ?? 'ghost';

  const roundedDistance = roundedMilesText(distance);
  const showsDirections = !(compact && result.virtual);

  const detailsClassName = cn(
    compact ? 'min-h-8 w-full gap-1 px-1 py-2' : 'flex-1 gap-1',
    'text-primary',
    buttonVariants({
      variant: compact ? 'highlight' : viewDetailsButtonVariant,
    }),
  );
  const detailsLink = (
    <DetailsLink
      result={result}
      className={detailsClassName}
      text={
        compact
          ? appConfig.search.texts?.viewDetailsText ||
            t('call_to_action.visit_page', { defaultValue: 'Details Page' })
          : undefined
      }
    />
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
      {compact && (
        <div
          className="relative flex min-h-6 items-center justify-center"
          data-testid="card-divider"
        >
          <Separator className="absolute inset-x-0 top-1/2" />
          <CardOpenButton cardId={result._id} name={result.name} />
        </div>
      )}
      <div
        className={cn(
          'grid w-full gap-2',
          toColumns(result, compact),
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
              onClick={() =>
                trackListingClick('phone_click', String(result.id))
              }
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
              onClick={() => {
                trackEvent(
                  AnalyticsEvent.WebsiteButtonClick,
                  AnalyticsTools.Matomo,
                  {
                    resourceId: String(result.id),
                  },
                );
                trackListingClick('website_button_click', String(result.id));
              }}
              className="w-full gap-1 overflow-hidden"
              referralType="website_referral"
              size="sm"
              resourceId={result.id}
              resourceData={result}
              variant="highlight"
            >
              <a
                href={result.website}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${t('call_to_action.view_website')} ${result.name} ${t('modal.share.opens_in_new_tab')}`}
              >
                <LinkIcon className="size-4" />{' '}
                <span className="truncate">
                  {t('call_to_action.view_website')}
                </span>
              </a>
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

        {showsDirections && (
          <GetDirectionsButton
            className={cn(
              'min-h-8 py-2 whitespace-normal',
              compact ? 'px-1' : 'px-2',
            )}
            data={result}
            coords={searchCoords}
            distance={compact ? roundedDistance : undefined}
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

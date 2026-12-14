'use client';

import { useAtomValue } from 'jotai';
import { LinkIcon, Phone } from 'lucide-react';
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
import { getPhoneHref } from '@/app/(app)/shared/utils/phone';
import { searchCoordinatesAtom } from '@/app/(app)/shared/store/search';

import { useResultNavFromClick } from '../../hooks/useNavFrom';
import { roundedMilesText } from '../../utils/fold-miles';
import { useCompactCard } from './compact-card-context';
import { SearchCardComponentProps } from './types';
import { useResourceCardEntry } from './use-resource-card-entry';

const FULL_ROW_COLUMNS = 'grid-cols-3';
const COMPACT_COLUMNS = ['grid-cols-2', 'grid-cols-3', 'grid-cols-4'] as const;
const STACK_ON_NARROW_CARD =
  '@max-md:grid-cols-2 @max-md:[&>*:last-child:nth-child(odd)]:col-span-2';

const toColumns = (
  result: { phone?: string | null; website?: string | null },
  compact: boolean,
) =>
  compact
    ? COMPACT_COLUMNS[
        Number(Boolean(result.phone)) + Number(Boolean(result.website))
      ]
    : FULL_ROW_COLUMNS;

export function ActionButtonsComponent({
  result,
  distance,
}: SearchCardComponentProps) {
  const compact = useCompactCard();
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
          variant: compact ? 'outline' : viewDetailsButtonVariant,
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

  return (
    <div className="@container flex flex-col gap-2 print:hidden">
      <div
        className={cn(
          'grid w-full gap-2',
          toColumns(result, compact),
          compact && STACK_ON_NARROW_CARD,
        )}
      >
        {compact && !result.phone ? null : result.phone ? (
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
          </ReferralButton>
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
          </ReferralButton>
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

        <GetDirectionsButton
          className={cn('min-h-8 py-2 whitespace-normal', compact && 'px-1')}
          data={result}
          coords={searchCoords}
          distance={compact ? roundedDistance : undefined}
        />
        {compact && detailsLink}
      </div>

      {!compact && (
        <div className="flex w-full items-center gap-2">{detailsLink}</div>
      )}
    </div>
  );
}

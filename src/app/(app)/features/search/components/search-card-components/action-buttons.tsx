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
  trackEvent,
} from '@/app/(app)/shared/lib/analytics';
import { cn } from '@/app/(app)/shared/lib/utils';
import { getPhoneHref } from '@/app/(app)/shared/utils/phone';
import { searchCoordinatesAtom } from '@/app/(app)/shared/store/search';

import { DetailsLink } from './details-link';
import { SearchCardComponentProps } from './types';
import { useListingAnalytics } from '@/app/(app)/shared/context/listing-analytics-context';

const ROW_COLUMNS = 'grid-cols-1 @xs:grid-cols-3';

export function ActionButtonsComponent({ result }: SearchCardComponentProps) {
  const { click: trackListingClick } = useListingAnalytics();
  const { t } = useTranslation('common');
  const appConfig = useAppConfig();
  const searchCoords = useAtomValue(searchCoordinatesAtom);
  const viewDetailsButtonVariant =
    appConfig.search.texts?.viewDetailsButtonVariant ?? 'ghost';

  const detailsLink = (
    <DetailsLink
      result={result}
      className={cn(
        'flex-1 gap-1 text-primary',
        buttonVariants({ variant: viewDetailsButtonVariant }),
      )}
    />
  );

  return (
    <div className="@container flex flex-col gap-2 print:hidden">
      <div className={cn('grid w-full gap-2', ROW_COLUMNS)}>
        {result.phone ? (
          <ReferralButton
            asChild
            className="w-full gap-1 overflow-hidden"
            size="sm"
            referralType="call_referral"
            resourceId={result.id}
            resourceData={result}
            variant="highlight"
            onClick={() => trackListingClick('phone_click', String(result.id))}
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

        {result.website ? (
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
          className="min-h-8 px-2 py-2 whitespace-normal"
          data={result}
          coords={searchCoords}
        />
      </div>

      <div className="flex w-full items-center gap-2">{detailsLink}</div>
    </div>
  );
}

'use client';

import { cloneElement, type ReactElement, type ReactNode } from 'react';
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

import { useDirectionsOrigin } from '../../hooks/useDirectionsOrigin';
import { DetailsLink } from './details-link';
import { SearchCardComponentProps } from './types';
import { useListingAnalytics } from '@/app/(app)/shared/context/listing-analytics-context';

/** One per row until the card itself (not the screen) has room for three. */
const ROW_COLUMNS = 'grid-cols-1 @xs:grid-cols-3';

type ContactActionProps = {
  result: SearchCardComponentProps['result'];
  referralType: 'call_referral' | 'website_referral';
  label: ReactNode;
  action?: {
    link: ReactElement;
    onClick: () => void;
  };
};

function ContactAction({
  result,
  referralType,
  label,
  action,
}: ContactActionProps) {
  const shared = {
    className: 'w-full gap-1 overflow-hidden',
    size: 'sm',
    variant: 'highlight',
    referralType,
    resourceId: result.id,
    resourceData: result,
  } as const;

  if (!action) {
    return (
      <ReferralButton {...shared} disabled>
        {label}
      </ReferralButton>
    );
  }

  return (
    <ReferralButton {...shared} asChild onClick={action.onClick}>
      {cloneElement(action.link, undefined, label)}
    </ReferralButton>
  );
}

export function ActionButtonsComponent({ result }: SearchCardComponentProps) {
  const { click: trackListingClick } = useListingAnalytics();
  const { t } = useTranslation('common');
  const appConfig = useAppConfig();
  const directionsOrigin = useDirectionsOrigin();
  const viewDetailsButtonVariant =
    appConfig.search.texts?.viewDetailsButtonVariant ?? 'ghost';

  return (
    <div className="@container flex flex-col gap-2 print:hidden">
      <div className={cn('grid w-full gap-2', ROW_COLUMNS)}>
        <ContactAction
          result={result}
          referralType="call_referral"
          label={
            <>
              <Phone className="size-4" />{' '}
              <span className="truncate"> {t('call_to_action.call')} </span>
            </>
          }
          action={
            result.phone
              ? {
                  link: (
                    <Link
                      href={getPhoneHref(result.phone)}
                      aria-label={`${t('call_to_action.call')} ${result.name}`}
                      prefetch={false}
                    />
                  ),
                  onClick: () =>
                    trackListingClick('phone_click', String(result.id)),
                }
              : undefined
          }
        />

        <ContactAction
          result={result}
          referralType="website_referral"
          label={
            <>
              <LinkIcon className="size-4" />{' '}
              <span className="truncate">
                {t('call_to_action.view_website')}
              </span>
            </>
          }
          action={
            result.website
              ? {
                  link: (
                    <a
                      href={result.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${t('call_to_action.view_website')} ${result.name} ${t('modal.share.opens_in_new_tab')}`}
                    />
                  ),
                  onClick: () => {
                    trackEvent(
                      AnalyticsEvent.WebsiteButtonClick,
                      AnalyticsTools.Matomo,
                      { resourceId: String(result.id) },
                    );
                    trackListingClick(
                      'website_button_click',
                      String(result.id),
                    );
                  },
                }
              : undefined
          }
        />

        <GetDirectionsButton
          className="min-h-8 px-2 py-2 whitespace-normal"
          data={result}
          coords={directionsOrigin}
        />
      </div>

      <div className="flex w-full items-center gap-2">
        <DetailsLink
          result={result}
          className={cn(
            'text-primary flex-1 gap-1',
            buttonVariants({ variant: viewDetailsButtonVariant }),
          )}
        />
      </div>
    </div>
  );
}

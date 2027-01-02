'use client';

import { Globe, Mail, MapPin, Phone } from 'lucide-react';
import { type ComponentType, type ReactNode, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { GetDirectionsButton } from '@/app/(app)/shared/components/get-directions-button';
import { Link } from '@/app/(app)/shared/components/link';
import { ReferralButton } from '@/app/(app)/shared/components/referral-button';
import { buttonVariants } from '@/app/(app)/shared/components/ui/button';
import { Separator } from '@/app/(app)/shared/components/ui/separator';
import { useListingAnalytics } from '@/app/(app)/shared/context/listing-analytics-context';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import {
  AnalyticsEvent,
  AnalyticsTools,
  trackEvent,
} from '@/app/(app)/shared/lib/analytics';
import { cn } from '@/app/(app)/shared/lib/utils';
import type { ResultType } from '@/app/(app)/shared/store/results';
import {
  formatPhoneNumber,
  getPhoneHref,
} from '@/app/(app)/shared/utils/phone';

import { detailsIdOf } from '../hooks/useCardOpen';
import { useCloseOnClickAway } from '../hooks/useCloseOnClickAway';
import { useDirectionsOrigin } from '../hooks/useDirectionsOrigin';
import { SearchCardComponentId } from '../types/card-component-ids';
import { AddressComponent } from './search-card-components/address';
import { ApplicationProcessComponent } from './search-card-components/application-process';
import { CardOpenButton } from './search-card-components/card-open-button';
import { CardShareButton } from './search-card-components/card-share-button';
import { useAlwaysOpenCard } from './search-card-components/compact-card-context';
import { CategoriesComponent } from './search-card-components/categories';
import { DetailsLink } from './search-card-components/details-link';
import { EligibilityComponent } from './search-card-components/eligibility';
import { HoursComponent } from './search-card-components/hours';

const ROW_BUTTON =
  'h-auto min-h-9 w-full gap-1 px-1 py-2 whitespace-normal max-md:min-h-11';
const CONTACT_LINK =
  'h-auto min-h-7 min-w-0 justify-start p-0 text-left text-sm font-normal whitespace-normal underline underline-offset-2 [overflow-wrap:anywhere] max-md:min-h-11';

function ContactRow({
  icon: Icon,
  id,
  label,
  children,
}: {
  id: 'address' | 'phone' | 'website' | 'email';
  icon: typeof Phone;
  label: string;
  children: ReactNode;
}) {
  return (
    <div data-component-id={id} className="flex min-w-0 items-start gap-2">
      <Icon
        className="text-primary mt-1.5 size-4 shrink-0 max-md:mt-3.5"
        aria-hidden="true"
      />
      <span className="sr-only">{label}: </span>
      {children}
    </div>
  );
}

function PhoneRow({ result }: { result: ResultType }) {
  const { t } = useTranslation('common');
  const { click: trackListingClick } = useListingAnalytics();
  const resourceId = String(result.id);

  if (!result.phone) return null;

  return (
    <ContactRow
      id="phone"
      icon={Phone}
      label={t('call_to_action.phone', { defaultValue: 'Phone' })}
    >
      <ReferralButton
        asChild
        variant="link"
        className={CONTACT_LINK}
        referralType="call_referral"
        resourceId={result.id}
        resourceData={result}
        onClick={() => {
          trackEvent(AnalyticsEvent.PhoneClick, AnalyticsTools.UmamiAndMatomo, {
            resourceId,
          });
          trackListingClick('phone_click', resourceId);
        }}
      >
        <Link href={getPhoneHref(result.phone)} prefetch={false}>
          {formatPhoneNumber(result.phone)}
        </Link>
      </ReferralButton>
    </ContactRow>
  );
}

function WebsiteRow({ result }: { result: ResultType }) {
  const { t } = useTranslation('common');
  const { click: trackListingClick } = useListingAnalytics();
  const resourceId = String(result.id);

  if (!result.website) return null;

  return (
    <ContactRow
      id="website"
      icon={Globe}
      label={t('call_to_action.view_website')}
    >
      <ReferralButton
        asChild
        variant="link"
        className={CONTACT_LINK}
        referralType="website_referral"
        resourceId={result.id}
        resourceData={result}
        onClick={() => {
          trackEvent(
            AnalyticsEvent.WebsiteClick,
            AnalyticsTools.UmamiAndMatomo,
            { resourceId },
          );
          trackListingClick('website_click', resourceId);
        }}
      >
        <a href={result.website} target="_blank" rel="noopener noreferrer">
          {result.website}
        </a>
      </ReferralButton>
    </ContactRow>
  );
}

function AddressRow({
  result,
  distance,
}: {
  result: ResultType;
  distance?: string;
}) {
  const { t } = useTranslation('common');
  const directionsOrigin = useDirectionsOrigin();

  if (!result.address || result.virtual) {
    return (
      <div data-component-id="address">
        <AddressComponent result={result} distance={distance} />
      </div>
    );
  }

  return (
    <ContactRow
      id="address"
      icon={MapPin}
      label={t('call_to_action.address', { defaultValue: 'Address' })}
    >
      <GetDirectionsButton
        className={cn(
          CONTACT_LINK,
          'flex-none border-0 shadow-none print:inline-flex',
        )}
        variant="link"
        icon={null}
        data={result}
        coords={directionsOrigin}
        text={[result.address, distance].filter(Boolean).join(' · ')}
      />
    </ContactRow>
  );
}

function EmailRow({ result }: { result: ResultType }) {
  const { t } = useTranslation('common');

  if (!result.email) return null;

  return (
    <ContactRow
      id="email"
      icon={Mail}
      label={t('call_to_action.email', { defaultValue: 'Email' })}
    >
      <a
        href={`mailto:${result.email}`}
        className={cn(buttonVariants({ variant: 'link' }), CONTACT_LINK)}
      >
        {result.email}
      </a>
    </ContactRow>
  );
}

const PARTS_OF_AN_OPEN_CARD: Record<
  string,
  ComponentType<{ result: ResultType }>
> = {
  [SearchCardComponentId.ELIGIBILITY]: EligibilityComponent,
  [SearchCardComponentId.HOURS]: HoursComponent,
  [SearchCardComponentId.APPLICATION_PROCESS]: ApplicationProcessComponent,
};

const CONTACT_PARTS: string[] = [
  SearchCardComponentId.ADDRESS,
  SearchCardComponentId.PHONE,
  SearchCardComponentId.WEBSITE,
];

function OpenedPart({
  id,
  result,
  distance,
  isOpen,
}: {
  id: string;
  result: ResultType;
  distance?: string;
  isOpen: boolean;
}) {
  switch (id) {
    case SearchCardComponentId.ADDRESS:
      return <AddressRow result={result} distance={distance} />;
    case SearchCardComponentId.PHONE:
      return <PhoneRow result={result} />;
    case SearchCardComponentId.WEBSITE:
      return <WebsiteRow result={result} />;
    case SearchCardComponentId.CATEGORIES:
      return (
        <div data-component-id={id}>
          <CategoriesComponent result={result} />
        </div>
      );
    default: {
      const Part = PARTS_OF_AN_OPEN_CARD[id];
      return Part && isOpen ? (
        <div data-component-id={id}>
          <Part result={result} />
        </div>
      ) : null;
    }
  }
}

export function CardDetails({
  parts,
  result,
  distance,
}: {
  parts: string[];
  result: ResultType;
  distance?: string;
}) {
  const { t } = useTranslation('common');
  const appConfig = useAppConfig();
  const { isOpen, details } = useCloseOnClickAway(result._id);
  const isAlwaysOpen = useAlwaysOpenCard();
  const linkRef = useRef<HTMLDivElement>(null);
  const afterContacts =
    parts.findLastIndex((id) => CONTACT_PARTS.includes(id)) + 1;
  const openedPart = (id: string) => (
    <OpenedPart
      key={id}
      id={id}
      result={result}
      distance={distance}
      isOpen={isOpen}
    />
  );

  return (
    <>
      <div
        data-component-id="actionButtons"
        className="flex flex-col gap-2 print:hidden"
      >
        <Separator data-testid="card-divider" />
        <div
          className={cn(
            'grid gap-2',
            isAlwaysOpen ? 'grid-cols-2' : 'grid-cols-3',
          )}
          data-testid="card-actions"
        >
          {!isAlwaysOpen && (
            <CardOpenButton
              cardId={result._id}
              name={result.name}
              className={ROW_BUTTON}
            />
          )}
          <div ref={linkRef} className="flex">
            <DetailsLink
              result={result}
              className={cn(
                buttonVariants({ variant: 'highlight' }),
                ROW_BUTTON,
                'text-primary text-center',
              )}
              text={
                appConfig.search.texts?.viewDetailsText ||
                t('call_to_action.visit_page', {
                  defaultValue: 'Details Page',
                })
              }
            />
          </div>
          <CardShareButton
            linkRef={linkRef}
            name={result.name}
            className={ROW_BUTTON}
          />
        </div>
      </div>
      <div
        ref={details}
        id={isOpen && !isAlwaysOpen ? detailsIdOf(result._id) : undefined}
        data-testid={isOpen ? 'card-details' : undefined}
        className={cn('flex-col gap-2', isOpen ? 'flex' : 'hidden print:flex')}
      >
        {parts.slice(0, afterContacts).map(openedPart)}
        <EmailRow result={result} />
        {parts.slice(afterContacts).map(openedPart)}
      </div>
    </>
  );
}

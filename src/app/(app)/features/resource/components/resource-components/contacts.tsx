'use client';

import { IdCard, Phone, Send, UserRound } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { Typography } from '@/app/(app)/shared/components/ui/typography';
import {
  AnalyticsEvent,
  AnalyticsTools,
  trackEvent,
} from '@/app/(app)/shared/lib/analytics';
import {
  formatPhoneNumber,
  getPhoneHref,
} from '@/app/(app)/shared/utils/phone';
import { Resource } from '@/types/resource';

import { Datum } from '../datum';
import { useListingAnalytics } from '@/app/(app)/shared/context/listing-analytics-context';

export function ContactsComponent({ resource }: { resource: Resource }) {
  const { click: trackListingClick } = useListingAnalytics();
  const { t } = useTranslation('page-resource');

  const sortedContacts = useMemo(() => {
    if (!resource.contacts || resource.contacts.length === 0) {
      return [];
    }

    return [...resource.contacts].sort((a, b) => a.priority - b.priority);
  }, [resource.contacts]);

  if (sortedContacts.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2">
        <IdCard className="size-4" />
        <Typography variant="label" size="sm" as="h3">
          {t('contacts')}
        </Typography>
      </div>
      <div className="flex flex-row flex-wrap gap-y-2">
        {sortedContacts.map((contact) => (
          <div key={contact.id} className="flex w-full flex-col pl-6 lg:w-1/2">
            <Datum
              icon={UserRound}
              description={
                contact.title
                  ? `${contact.name} (${contact.title})`
                  : contact.name
              }
              shouldParseHtml={false}
              withPadding={false}
            />
            {contact.email && (
              <Datum
                icon={Send}
                description={contact.email}
                url={`mailto:${contact.email}`}
                onClick={() => {
                  trackEvent(AnalyticsEvent.EmailClick, AnalyticsTools.Matomo, {
                    resourceId: resource.id,
                  });
                  trackListingClick('email_click', resource.id);
                }}
                shouldParseHtml={false}
                withPadding={false}
                size="sm"
              />
            )}
            {contact.phones && contact.phones.length > 0 && (
              <div className="flex flex-col gap-2">
                {contact.phones.map((phone, index) => (
                  <Datum
                    key={`${contact.id}-${phone.number}-${index}`}
                    icon={Phone}
                    description={
                      phone.description
                        ? `${formatPhoneNumber(phone.number)} (${phone.description})`
                        : formatPhoneNumber(phone.number)
                    }
                    url={getPhoneHref(phone.number)}
                    onClick={() => {
                      const resourceId = resource.id;
                      trackEvent(
                        AnalyticsEvent.PhoneClick,
                        AnalyticsTools.UmamiAndMatomo,
                        { resourceId },
                      );
                      trackListingClick('phone_click', resourceId);
                    }}
                    urlTarget="_self"
                    shouldParseHtml={false}
                    withPadding={false}
                    size="sm"
                  />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

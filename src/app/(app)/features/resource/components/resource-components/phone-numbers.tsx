'use client';

import { MessageSquare, Phone, Printer } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import {
  formatPhoneNumber,
  getPhoneHref,
} from '@/app/(app)/shared/utils/phone';
import { Resource } from '@/types/resource';

import {
  AnalyticsEvent,
  AnalyticsTools,
  trackEvent,
} from '../../../../shared/lib/analytics';
import { Datum } from '../datum';
import { useListingAnalytics } from '@/app/(app)/shared/context/listing-analytics-context';

export function PhoneNumbersComponent({ resource }: { resource: Resource }) {
  const { click: trackListingClick } = useListingAnalytics();
  const { t } = useTranslation('page-resource');

  const mappedPhoneNumbers = useMemo(() => {
    const phoneNumbers = resource.phoneNumbers ?? [];
    return phoneNumbers.map((phone) => {
      const { description, number, type } = phone;

      let Icon = Phone;
      let label = t('voice');

      if (type === 'fax') {
        Icon = Printer;
        label = t('fax');
      } else if (type === 'textphone') {
        Icon = MessageSquare;
        label = t('textphone');
      }

      return {
        description,
        Icon,
        label,
        number,
      };
    });
  }, [resource.phoneNumbers, t]);

  if (mappedPhoneNumbers.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap">
      {mappedPhoneNumbers.map(({ description, Icon, label, number }) => (
        <Datum
          key={number}
          icon={Icon}
          title={label}
          labelAs="h3"
          subtitle={description}
          description={formatPhoneNumber(number)}
          url={getPhoneHref(number)}
          urlAriaLabel={`${label}${description ? ` - ${description}` : ''}: ${formatPhoneNumber(number)}`}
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
          titleBelow
          shouldParseHtml={false}
          className="w-full lg:w-1/2"
        />
      ))}
    </div>
  );
}

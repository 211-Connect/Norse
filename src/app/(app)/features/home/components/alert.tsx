'use client';

import { AlertCircle } from 'lucide-react';

import { LocalizedLink } from '@/app/(app)/shared/components/LocalizedLink';
import { Alert as AlertComponent } from '@/app/(app)/shared/components/ui/alert';
import { buttonVariants } from '@/app/(app)/shared/components/ui/button';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { cn } from '@/app/(app)/shared/lib/utils';
import {
  AnalyticsEvent,
  AnalyticsTools,
  trackEvent,
} from '@/app/(app)/shared/lib/analytics';

type Direction = 'col' | 'row';

const getDirectionClass = (direction: Direction | undefined): string => {
  if (direction === 'col') {
    return 'flex-col items-start';
  }

  if (direction === 'row') {
    return 'flex-row items-center';
  }

  return 'flex-col items-start sm:flex-row sm:items-center';
};

type AlertProps = {
  itemsDirection?: 'col' | 'row';
};

export default function Alert({ itemsDirection }: AlertProps) {
  const appConfig = useAppConfig();
  const alerts = appConfig.alerts ?? [];

  if (alerts.length === 0) {
    return null;
  }

  return (
    <div
      className={cn(
        'p-2',
        itemsDirection === 'col' ? 'lg:p-4' : 'lg:p-8',
        'space-y-3',
      )}
    >
      {alerts.map((alert, index) => {
        const variant = alert.variant || 'destructive';

        return (
          <div
            key={`${alert.text}-${alert.url ?? ''}-${index}`}
            className="flex items-center justify-center"
          >
            <AlertComponent variant={variant} className="flex w-full max-w-3xl">
              <div
                className={cn(
                  'flex w-full gap-x-4 gap-y-3',
                  getDirectionClass(itemsDirection),
                )}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
                  <AlertCircle
                    className="size-6 shrink-0 sm:size-8"
                    aria-hidden="true"
                  />

                  <p className="min-w-0 text-left text-base font-semibold sm:text-lg">
                    {alert.text}
                  </p>
                </div>

                {alert.buttonText != null && alert.url != null && (
                  <LocalizedLink
                    className={cn(buttonVariants({ variant }))}
                    href={alert.url}
                    target={alert.target}
                    onClick={() =>
                      trackEvent(
                        AnalyticsEvent.AlertClick,
                        AnalyticsTools.Umami,
                        {
                          alertTitle: alert.text ?? '',
                        },
                      )
                    }
                  >
                    {alert.buttonText}
                  </LocalizedLink>
                )}
              </div>
            </AlertComponent>
          </div>
        );
      })}
    </div>
  );
}

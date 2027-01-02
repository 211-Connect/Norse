'use client';

import { HoursComponent as ResourceHoursComponent } from '../../../resource/components/resource-components';
import { useCompactCard } from './compact-card-context';
import { SearchCardComponentProps } from './types';

export function HoursComponent({ result }: SearchCardComponentProps) {
  const compact = useCompactCard();
  return (
    <div data-testid="card-hours">
      <ResourceHoursComponent
        resource={result}
        withPadding={false}
        iconColor="text-primary"
        withTitle={compact}
        labelSrOnly
      />
    </div>
  );
}

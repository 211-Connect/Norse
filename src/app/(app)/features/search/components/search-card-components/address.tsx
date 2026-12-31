'use client';

import { AddressComponent as ResourceAddressComponent } from '../../../resource/components/resource-components';
import { SearchCardComponentProps } from './types';

export function AddressComponent({
  result,
  distance,
  virtualLabelOnly = true,
}: SearchCardComponentProps & { virtualLabelOnly?: boolean }) {
  return (
    <ResourceAddressComponent
      resource={result}
      withIcon
      searchDistance={distance}
      virtualLabelOnly={virtualLabelOnly}
    />
  );
}

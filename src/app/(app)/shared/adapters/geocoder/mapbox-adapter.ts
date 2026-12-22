import { GeocodeResult } from '@/types/resource';

import { acceptedLookup } from '../../lib/refused-lookup';
import { forwardGeocode as forwardGeocodeAction } from '../../serverActions/geocoding/forwardGeocode';
import { reverseGeocode as reverseGeocodeAction } from '../../serverActions/geocoding/reverseGeocode';
import {
  BaseGeocoderAdapter,
  ForwardGeocoderOptions,
  GeocoderOptions,
} from './base-geocoder-adapter';

export class MapboxAdapter extends BaseGeocoderAdapter {
  async forwardGeocode(
    address: string,
    options: ForwardGeocoderOptions,
  ): Promise<GeocodeResult[]> {
    return acceptedLookup(await forwardGeocodeAction(address, options));
  }

  async reverseGeocode(
    coords: string,
    options: GeocoderOptions,
  ): Promise<GeocodeResult[]> {
    return acceptedLookup(await reverseGeocodeAction(coords, options));
  }
}

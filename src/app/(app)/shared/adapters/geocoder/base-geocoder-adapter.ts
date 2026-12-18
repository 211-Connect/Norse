import { GeocodeResult } from '@/types/resource';

export type GeocoderOptions = { locale: string; tenantId: string };

export type ForwardGeocoderOptions = GeocoderOptions & {
  /** Ranks hits near this "lng,lat" first. */
  proximity?: string;
};

export abstract class BaseGeocoderAdapter {
  abstract forwardGeocode(
    address: string,
    options: ForwardGeocoderOptions,
  ): Promise<GeocodeResult[]>;

  abstract reverseGeocode(
    coordinates: string,
    options: GeocoderOptions,
  ): Promise<GeocodeResult[]>;
}

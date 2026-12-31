'use client';

import { useEffect, useState } from 'react';

import { BaseGeocoderAdapter } from '../adapters/geocoder/base-geocoder-adapter';

const mapbox = import('../adapters/geocoder/mapbox-adapter');

export function useGeocodingAdapter() {
  const [adapter, setAdapter] = useState<BaseGeocoderAdapter>();

  useEffect(() => {
    void mapbox.then(({ MapboxAdapter }) => setAdapter(new MapboxAdapter()));
  }, []);

  return adapter;
}

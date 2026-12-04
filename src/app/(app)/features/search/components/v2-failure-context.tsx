'use client';

import { createContext, useContext } from 'react';

export type V2Failure = {
  failed: boolean;
  retry: () => void;
  retrying: boolean;
};

const NOT_FAILED: V2Failure = {
  failed: false,
  retry: () => undefined,
  retrying: false,
};

const V2FailureContext = createContext<V2Failure>(NOT_FAILED);

export const V2FailureProvider = V2FailureContext.Provider;

export const useV2Failure = () => useContext(V2FailureContext);

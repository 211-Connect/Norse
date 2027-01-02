'use client';

import { createContext, useContext } from 'react';

export const CompactCardContext = createContext(false);

export const useCompactCard = () => useContext(CompactCardContext);

export const AlwaysOpenCardContext = createContext(false);

export const useAlwaysOpenCard = () => useContext(AlwaysOpenCardContext);

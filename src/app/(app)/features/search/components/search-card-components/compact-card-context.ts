'use client';

import { createContext, useContext } from 'react';

export const CompactCardContext = createContext(false);

export const useCompactCard = () => useContext(CompactCardContext);

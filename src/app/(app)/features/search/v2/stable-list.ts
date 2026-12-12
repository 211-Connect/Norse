import { useMemo } from 'react';

export const listOf = (value: string | null) =>
  (value ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

export const useStableList = (param: string | null) =>
  useMemo(() => listOf(param), [param]);

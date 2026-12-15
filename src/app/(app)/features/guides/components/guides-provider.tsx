'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  createContext,
  type ReactNode,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import type { GuidesData } from '@/app/(app)/features/guides/lib/types';

import { GuideDialog } from './guide-dialog';

/** Share-link params: `?guide=<template id>&area=<region id>`. */
export const GUIDE_PARAM = 'guide';
export const GUIDE_AREA_PARAM = 'area';

type GuidesContextValue = {
  data: GuidesData;
  openGuide: (id: number, areaId?: string | null) => void;
};

const GuidesContext = createContext<GuidesContextValue | null>(null);

export function useGuides(): GuidesContextValue {
  const value = useContext(GuidesContext);
  if (!value) throw new Error('useGuides needs a GuidesProvider');
  return value;
}

/** Opens the guide a share link names, once per link. */
function ShareLinkOpener({
  open,
}: {
  open: (id: number, areaId: string | null) => void;
}) {
  const searchParams = useSearchParams();
  const guide = searchParams?.get(GUIDE_PARAM);
  const area = searchParams?.get(GUIDE_AREA_PARAM) ?? null;

  useEffect(() => {
    const id = Number(guide);
    if (guide && Number.isInteger(id)) open(id, area);
  }, [guide, area, open]);

  return null;
}

/**
 * The tenant's guides and the page's one guide dialog. A share link
 * (`?guide=&area=`) opens the dialog on load; closing it drops the params.
 */
export function GuidesProvider({
  data,
  children,
}: {
  data: GuidesData;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState<{
    id: number;
    areaId: string | null;
  } | null>(null);

  const openGuide = useCallback(
    (id: number, areaId: string | null = null) => {
      if (data.guides.some((guide) => guide.id === id)) {
        setOpen({ id, areaId });
      }
    },
    [data.guides],
  );

  const close = useCallback(() => {
    setOpen(null);
    const params = new URLSearchParams(window.location.search);
    if (!params.has(GUIDE_PARAM)) return;
    params.delete(GUIDE_PARAM);
    params.delete(GUIDE_AREA_PARAM);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : (pathname ?? '/'), {
      scroll: false,
    });
  }, [router, pathname]);

  const value = useMemo(() => ({ data, openGuide }), [data, openGuide]);
  const guide = data.guides.find(({ id }) => id === open?.id) ?? null;

  return (
    <GuidesContext.Provider value={value}>
      {children}
      <Suspense fallback={null}>
        <ShareLinkOpener open={openGuide} />
      </Suspense>
      <GuideDialog
        guide={guide}
        areas={data.areas}
        initialAreaId={open?.areaId}
        onClose={close}
      />
    </GuidesContext.Provider>
  );
}

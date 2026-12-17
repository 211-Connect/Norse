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

import type {
  GuidesData,
  ReadyMadeArea,
} from '@/app/(app)/features/guides/lib/types';

import { GuideDialog } from './guide-dialog';

/** Share-link params: `?guide=<template id>&area=<region id>`. */
export const GUIDE_PARAM = 'guide';
export const GUIDE_AREA_PARAM = 'area';

type OpenGuide = (
  id: number,
  areaId?: string | null,
  /** Make and download at once (a ready-made link). */
  options?: { start?: boolean },
) => void;

type GuidesContextValue = {
  data: GuidesData;
  /** Listed areas with ready-made guides (docs/guides.md, "Ready-made guides"). */
  readyMade: ReadyMadeArea[];
  /** The listed area of the visitor's saved search location, if any. */
  visitorAreaId: string | null;
  openGuide: OpenGuide;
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
  readyMade = [],
  visitorAreaId = null,
  children,
}: {
  data: GuidesData;
  readyMade?: ReadyMadeArea[];
  visitorAreaId?: string | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState<{
    id: number;
    areaId: string | null;
    start: boolean;
  } | null>(null);

  const openGuide = useCallback<OpenGuide>(
    (id, areaId = null, options) => {
      if (data.guides.some((guide) => guide.id === id)) {
        setOpen({ id, areaId, start: Boolean(options?.start) });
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

  const value = useMemo(
    () => ({ data, readyMade, visitorAreaId, openGuide }),
    [data, readyMade, visitorAreaId, openGuide],
  );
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
        visitorAreaId={visitorAreaId}
        start={open?.start}
        onClose={close}
      />
    </GuidesContext.Provider>
  );
}

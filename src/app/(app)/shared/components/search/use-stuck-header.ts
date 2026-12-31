import { type RefObject, useEffect, useState } from 'react';

import {
  HEADER_ID,
  SEARCH_CONTAINER_ID,
  SEARCH_STUCK_ATTRIBUTE,
} from '../../lib/constants';
import {
  headerBottom,
  phoneStackBottom,
  searchBarSticks,
} from '../../lib/sticky-stack';
import {
  HEADER_LEAVING_ATTRIBUTE,
  HEADER_SHRINK_VAR,
  headerShrinkFor,
  PAGE_SCROLLS_QUERY,
  SIDEWAYS_TABLET_QUERY,
} from '../../lib/tablet-header';

const PHONE_QUERY = '(max-width: 767.98px)';
const LESS_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const PHONE_BAR_PADDING_PX = 6;

const matches = (query: string) => window.matchMedia(query).matches;

function markScrolledPage() {
  document.documentElement.toggleAttribute(
    SEARCH_STUCK_ATTRIBUTE,
    matches(PAGE_SCROLLS_QUERY) && window.scrollY > 0,
  );
}

function shrinkHeaderWithList() {
  const root = document.documentElement;
  const shrink = matches(SIDEWAYS_TABLET_QUERY)
    ? headerShrinkFor(
        document.getElementById(SEARCH_CONTAINER_ID)?.scrollTop ?? 0,
        document.getElementById(HEADER_ID)?.offsetHeight ?? 0,
        matches(LESS_MOTION_QUERY),
      )
    : 0;
  root.style.setProperty(HEADER_SHRINK_VAR, `${shrink}px`);
  root.toggleAttribute(HEADER_LEAVING_ATTRIBUTE, shrink > 0);
}

function clearHeaderMarks() {
  const root = document.documentElement;
  root.removeAttribute(SEARCH_STUCK_ATTRIBUTE);
  root.style.removeProperty(HEADER_SHRINK_VAR);
  root.removeAttribute(HEADER_LEAVING_ATTRIBUTE);
}

function onScrollOrResize(read: () => void) {
  const options = { passive: true, capture: true };
  const phone = window.matchMedia(PHONE_QUERY);
  const observer = new ResizeObserver(read);
  const header = document.getElementById(HEADER_ID);
  document.addEventListener('scroll', read, options);
  window.addEventListener('resize', read);
  phone.addEventListener('change', read);
  if (header) observer.observe(header);
  observer.observe(document.body);
  return () => {
    document.removeEventListener('scroll', read, options);
    window.removeEventListener('resize', read);
    phone.removeEventListener('change', read);
    observer.disconnect();
  };
}

export function useStuckHeader(formRef: RefObject<HTMLFormElement | null>) {
  const [scrolledPast, setScrolledPast] = useState(false);
  const [barTop, setBarTop] = useState(0);

  useEffect(() => {
    const placeBar = () => {
      const form = formRef.current;
      if (!form?.getClientRects().length) return setScrolledPast(false);
      const top = headerBottom();
      const padding = matches(PHONE_QUERY) ? PHONE_BAR_PADDING_PX : 0;
      setBarTop(top);
      setScrolledPast(
        searchBarSticks(form.getBoundingClientRect().top, top + padding),
      );
    };
    const read = () => {
      markScrolledPage();
      shrinkHeaderWithList();
      placeBar();
    };
    read();
    const stopReading = onScrollOrResize(read);
    return () => {
      stopReading();
      clearHeaderMarks();
    };
  }, [formRef]);

  useEffect(() => {
    const { style } = document.documentElement;
    style.scrollPaddingTop = scrolledPast
      ? `calc(${phoneStackBottom()}px + 1.5rem)`
      : '';
    style.scrollPaddingBottom = '5rem';
    return () => {
      style.scrollPaddingTop = '';
      style.scrollPaddingBottom = '';
    };
  }, [scrolledPast]);

  return { scrolledPast, barTop };
}

'use client';

import {
  type ProviderProps,
  TourProvider as ReactourProvider,
  useTour,
} from '@reactour/tour';
import {
  type CSSProperties,
  PropsWithChildren,
  useEffect,
  useRef,
} from 'react';

import { getScrollbarWidth } from '@/app/(app)/shared/lib/utils';

import { ACCESSIBLE_TOUR_ACCENT } from '../theme/theme-config';
import {
  TourPopoverContent,
  scrollingPopover,
  tourPartStyles,
} from './tour-popover-content';

const TOUR_TRIGGER_SELECTOR = '[data-home-tour-trigger="true"]';

let lockedBodyScrollY = 0;

function returnFocusToTrigger(): void {
  const trigger = document.querySelector<HTMLElement>(TOUR_TRIGGER_SELECTOR);
  trigger?.focus();
}

function lockBodyScroll(): void {
  lockedBodyScrollY = window.scrollY;
  const scrollbarWidth = getScrollbarWidth();

  document.body.style.position = 'fixed';
  document.body.style.top = `-${lockedBodyScrollY}px`;
  document.body.style.width = '100%';
  document.body.style.left = '0';
  document.body.style.right = '0';

  if (scrollbarWidth > 0) {
    document.body.style.paddingRight = `${scrollbarWidth}px`;
  }
}

function unlockBodyScroll(): void {
  const parsedTop = Number.parseInt(document.body.style.top || '0', 10);
  const scrollY = Number.isNaN(parsedTop) ? lockedBodyScrollY : -parsedTop;

  document.body.style.position = '';
  document.body.style.top = '';
  document.body.style.width = '';
  document.body.style.left = '';
  document.body.style.right = '';
  document.body.style.paddingRight = '';

  window.scrollTo(0, scrollY);
}

function TourTriggerFocusReturn() {
  const { isOpen } = useTour();
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen && wasOpenRef.current) {
      returnFocusToTrigger();
    }
    wasOpenRef.current = isOpen;
  }, [isOpen]);

  return null;
}

// @reactour/tour ships React 18 types; casting here keeps ProviderProps checked
// while resolving the JSX element-type mismatch under React 19.
const TypedProvider = ReactourProvider as React.ComponentType<ProviderProps>;

export const TourProvider = ({ children }: PropsWithChildren) => {
  return (
    <TypedProvider
      steps={[]}
      className="home-tour-popover"
      ContentComponent={TourPopoverContent}
      scrollSmooth
      afterOpen={lockBodyScroll}
      beforeClose={unlockBodyScroll}
      inViewThreshold={{ x: 16, y: 24 }}
      disableInteraction={({ currentStep }) => currentStep === 0}
      styles={{
        ...tourPartStyles,
        popover: (baseStyles) =>
          ({
            ...scrollingPopover(baseStyles),
            '--reactour-accent': ACCESSIBLE_TOUR_ACCENT,
            width: 'min(36rem, calc(100vw - 2rem))',
            maxWidth: 'calc(100vw - 2rem)',
            maxHeight: 'calc(100dvh - 2rem)',
            padding: '1rem 1rem 1.25rem',
          }) as CSSProperties,
      }}
    >
      <TourTriggerFocusReturn />
      {children}
    </TypedProvider>
  );
};

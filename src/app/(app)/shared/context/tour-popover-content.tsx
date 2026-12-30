'use client';

import {
  type PopoverContentProps,
  type StylesObj,
  components,
} from '@reactour/tour';
import { type CSSProperties, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { ACCESSIBLE_TOUR_ACCENT } from '../theme/theme-config';

export const TOUR_DIALOG_ID = 'home-page-tour-dialog';
const TOUR_TITLE_ID = 'home-page-tour-title';
const DISABLED_TOUR_TABINDEX_ATTR = 'data-tour-original-tabindex';
const INACTIVE_DOT_COLOR = '#5e5e5e';

const focusableSelector = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const accent = `var(--reactour-accent, ${ACCESSIBLE_TOUR_ACCENT})`;

export const scrollingPopover = <Style,>(base: Style) => ({
  ...base,
  overflow: 'auto' as const,
  overscrollBehavior: 'contain' as const,
});

export const tourPartStyles = {
  badge: (base) => ({
    ...base,
    position: 'static',
    top: 'auto',
    left: 'auto',
    minWidth: '1.875em',
    boxSizing: 'border-box',
    boxShadow: 'none',
    backgroundColor: ACCESSIBLE_TOUR_ACCENT,
    color: '#ffffff',
    gridColumn: '1',
    gridRow: '1',
    alignSelf: 'center',
    justifySelf: 'start',
  }),
  close: (base) => ({
    ...base,
    position: 'static',
    width: 44,
    height: 44,
    margin: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gridColumn: '2',
    gridRow: '1',
    alignSelf: 'start',
    justifySelf: 'end',
  }),
  svg: (base) => ({ ...base, width: 16, height: 16, flexShrink: 0 }),
  controls: (base) => ({
    ...base,
    marginTop: 0,
    paddingTop: '0.75rem',
    borderTop: '1px solid rgba(15, 23, 42, 0.12)',
    background: 'inherit',
    flexShrink: 0,
    gridColumn: '1 / -1',
    gridRow: '3',
  }),
  button: (base) => ({
    ...base,
    width: 44,
    height: 44,
    padding: 12,
    borderRadius: 9999,
  }),
  dot: (base, state) => ({
    ...base,
    width: 24,
    height: 24,
    minWidth: 24,
    minHeight: 24,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    margin: 0,
    borderRadius: 9999,
    border: `2px solid ${state?.current ? accent : INACTIVE_DOT_COLOR}`,
    color: state?.current ? accent : INACTIVE_DOT_COLOR,
  }),
} satisfies StylesObj;

const dialogStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  gridTemplateRows: 'auto auto auto',
  alignItems: 'start',
  gap: '1rem',
};

const contentStyle: CSSProperties = {
  gridColumn: '1 / -1',
  gridRow: '2',
  width: '100%',
  minWidth: 0,
  minHeight: 0,
};

function getTourDialog(): HTMLElement | null {
  return document.getElementById(TOUR_DIALOG_ID);
}

function getFocusableElements(container: ParentNode): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(focusableSelector),
  ).filter((element) => element.getAttribute('aria-hidden') !== 'true');
}

function focusTourDialog(): void {
  const dialog = getTourDialog();
  if (!dialog) return;

  (getFocusableElements(dialog)[0] ?? dialog).focus();
}

function disableBackgroundFocus(dialog: HTMLElement): void {
  getFocusableElements(document)
    .filter((element) => !dialog.contains(element))
    .forEach((element) => {
      if (!element.hasAttribute(DISABLED_TOUR_TABINDEX_ATTR)) {
        element.setAttribute(
          DISABLED_TOUR_TABINDEX_ATTR,
          element.getAttribute('tabindex') ?? '',
        );
      }

      element.setAttribute('tabindex', '-1');
    });
}

function restoreBackgroundFocus(): void {
  document
    .querySelectorAll<HTMLElement>(`[${DISABLED_TOUR_TABINDEX_ATTR}]`)
    .forEach((element) => {
      const originalTabIndex = element.getAttribute(
        DISABLED_TOUR_TABINDEX_ATTR,
      );

      if (originalTabIndex) {
        element.setAttribute('tabindex', originalTabIndex);
      } else {
        element.removeAttribute('tabindex');
      }

      element.removeAttribute(DISABLED_TOUR_TABINDEX_ATTR);
    });
}

function trapTabKey(event: KeyboardEvent): void {
  const dialog = getTourDialog();
  if (!dialog) return;

  const focusableElements = getFocusableElements(dialog);
  const firstElement = focusableElements[0] ?? dialog;
  const lastElement = focusableElements.at(-1) ?? dialog;
  const activeElement = document.activeElement;

  if (!dialog.contains(activeElement)) {
    if (['Tab', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      firstElement.focus();
    }
    return;
  }

  if (event.key !== 'Tab') return;

  if (event.shiftKey && activeElement === firstElement) {
    event.preventDefault();
    lastElement.focus();
  } else if (!event.shiftKey && activeElement === lastElement) {
    event.preventDefault();
    firstElement.focus();
  }
}

function keepFocusInDialog(event: FocusEvent): void {
  const dialog = getTourDialog();
  const target = event.target;
  if (!dialog || !(target instanceof HTMLElement)) return;
  if (dialog.contains(target)) return;

  event.preventDefault();
  focusTourDialog();
}

function useDialogFocusLock(currentStep: number): void {
  useEffect(() => {
    const dialog = getTourDialog();
    if (!dialog) return;

    disableBackgroundFocus(dialog);
    const focusFrame = window.requestAnimationFrame(focusTourDialog);

    document.addEventListener('keydown', trapTabKey, true);
    document.addEventListener('focusin', keepFocusInDialog, true);

    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', trapTabKey, true);
      document.removeEventListener('focusin', keepFocusInDialog, true);
      restoreBackgroundFocus();
    };
  }, [currentStep]);
}

function TourControls({
  currentStep,
  stepCount,
  setCurrentStep,
}: {
  currentStep: number;
  stepCount: number;
  setCurrentStep: PopoverContentProps['setCurrentStep'];
}) {
  const { Arrow } = components;
  const arrowButton = (kind: 'prev' | 'next') => {
    const target = kind === 'prev' ? currentStep - 1 : currentStep + 1;
    const disabled = target < 0 || target >= stepCount;

    return (
      <button
        type="button"
        aria-label={`Go to ${kind} step`}
        aria-disabled={disabled}
        disabled={disabled}
        tabIndex={disabled ? -1 : 0}
        onClick={() => setCurrentStep(target)}
        style={tourPartStyles.button({
          display: 'block',
          border: 0,
          background: 'none',
          cursor: disabled ? 'not-allowed' : 'pointer',
        })}
      >
        <Arrow inverted={kind === 'next'} disabled={disabled} />
      </button>
    );
  };

  return (
    <div
      className="home-tour-navigation"
      style={tourPartStyles.controls({ display: 'flex' })}
    >
      {arrowButton('prev')}
      <div>
        {Array.from({ length: stepCount }, (_, index) => (
          <button
            key={index}
            type="button"
            aria-label={`Go to step ${index + 1}`}
            aria-current={index === currentStep ? 'step' : 'false'}
            onClick={() => setCurrentStep(index)}
            style={tourPartStyles.dot(
              {
                padding: 0,
                cursor: 'pointer',
                transition: 'opacity 0.3s, transform 0.3s',
                transform: `scale(${index === currentStep ? 1.25 : 1})`,
                background: index === currentStep ? accent : 'none',
              },
              { current: index === currentStep },
            )}
          />
        ))}
      </div>
      {arrowButton('next')}
    </div>
  );
}

export function TourPopoverContent({
  accessibilityOptions,
  currentStep,
  isHighlightingObserved,
  setCurrentStep,
  setIsOpen,
  steps,
  transition,
}: PopoverContentProps) {
  const { t } = useTranslation('page-home');
  const { Badge, Close, Content } = components;
  useDialogFocusLock(currentStep);

  return (
    <div
      id={TOUR_DIALOG_ID}
      role="dialog"
      aria-modal="true"
      aria-labelledby={TOUR_TITLE_ID}
      tabIndex={-1}
      style={dialogStyle}
    >
      <h2 id={TOUR_TITLE_ID} className="sr-only">
        {t('tour.dialog_title')}
      </h2>
      <Badge styles={tourPartStyles}>{currentStep + 1}</Badge>
      <Close
        {...{
          type: 'button',
          'aria-label': accessibilityOptions?.closeButtonAriaLabel,
        }}
        styles={tourPartStyles}
        onClick={() => setIsOpen(false)}
      />
      <div className="home-tour-scrollable-content" style={contentStyle}>
        <Content
          content={steps[currentStep]?.content}
          currentStep={currentStep}
          setCurrentStep={setCurrentStep}
          setIsOpen={setIsOpen}
          transition={transition}
          isHighlightingObserved={isHighlightingObserved}
        />
      </div>
      <TourControls
        currentStep={currentStep}
        stepCount={steps.length}
        setCurrentStep={setCurrentStep}
      />
    </div>
  );
}

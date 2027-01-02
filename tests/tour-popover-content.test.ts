import type { PopoverContentProps } from '@reactour/tour';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  TourPopoverContent,
  scrollingPopover,
} from '../src/app/(app)/shared/context/tour-popover-content';

function render(currentStep: number): string {
  return renderToStaticMarkup(
    createElement(TourPopoverContent, {
      currentStep,
      steps: [
        { selector: '.a', content: 'First step text' },
        { selector: '.b', content: 'Second step text' },
      ],
      accessibilityOptions: { closeButtonAriaLabel: 'Close Tour' },
      setCurrentStep: () => {},
      setIsOpen: () => {},
    } as unknown as PopoverContentProps),
  );
}

function button(markup: string, label: string): string {
  const match = markup.match(
    new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`),
  );
  assert.ok(match, `no button "${label}"`);
  return match[0];
}

test('the tour renders its own dialog, title, content and controls', () => {
  const markup = render(0);

  assert.match(markup, /role="dialog" aria-modal="true"/);
  assert.match(markup, /aria-labelledby="home-page-tour-title"/);
  assert.match(markup, /<h2 id="home-page-tour-title"/);
  assert.match(markup, /First step text/);
  assert.match(button(markup, 'Close Tour'), /type="button"/);
  assert.match(button(markup, 'Go to step 1'), /aria-current="step"/);
  assert.match(button(markup, 'Go to step 2'), /aria-current="false"/);
  assert.match(button(markup, 'Go to prev step'), / disabled=""/);
  assert.doesNotMatch(button(markup, 'Go to next step'), / disabled=""/);
});

test('the last step disables next and enables previous', () => {
  const markup = render(1);

  assert.match(markup, /Second step text/);
  assert.match(button(markup, 'Go to next step'), / disabled=""/);
  assert.doesNotMatch(button(markup, 'Go to prev step'), / disabled=""/);
});

test('the popover scrolls when the screen is shorter than its content', () => {
  const style = scrollingPopover({});
  assert.equal(style.overflow, 'auto');
  assert.equal(style.overscrollBehavior, 'contain');
});

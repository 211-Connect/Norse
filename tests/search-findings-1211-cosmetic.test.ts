import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { EmergencyBox } from '../src/app/(app)/features/search/components/emergency-box';
import { roundedMilesText } from '../src/app/(app)/features/search/utils/fold-miles';
import { scrollDistanceTracker } from '../src/app/(app)/shared/components/search/scroll-distance';

const APP = 'src/app/(app)/';
const read = (path: string) => readFileSync(`${APP}${path}`, 'utf8');

test('F5: map moves ease for at least 600 ms', () => {
  const map = read('shared/components/map/maplibre/map.tsx');
  const ease = Number(/const CARD_EASE_MS = (\d+);/.exec(map)?.[1]);
  assert.ok(ease >= 600);
  assert.match(map, /!isV2 \|\| !map \|\| !center\) return CARD_EASE_MS/);
  const durations = map.match(/\bduration: .+/g) ?? [];
  assert.ok(durations.length > 0);
  for (const duration of durations) {
    assert.match(duration, /^duration: moveDuration\(/);
  }
});

test('F9: card distance link shows rounded miles', () => {
  assert.equal(roundedMilesText('10.4 mi'), '10 mi');
  assert.equal(roundedMilesText('2.6 mi'), '3 mi');
  assert.equal(roundedMilesText(undefined), undefined);
  assert.equal(roundedMilesText('0.4 mi'), '0.4 mi');
  assert.equal(roundedMilesText('0.0 mi'), '0.0 mi');
  const button = read('shared/components/get-directions-button.tsx');
  assert.match(
    button,
    /\{distance \|\| text \|\| t\('call_to_action.get_directions'\)\}/,
  );
  assert.match(
    button,
    /const label = text \|\| t\('call_to_action.get_directions'\);/,
  );
  assert.match(
    button,
    /\{text \|\| t\('call_to_action.get_directions'\)\}\s*<\/ReferralButton>/,
  );
  const card = read(
    'features/search/components/search-card-components/action-buttons.tsx',
  );
  assert.match(card, /distance=\{compact \? roundedDistance : undefined\}/);
  assert.doesNotMatch(card, /text=\{compact/);
});

test('F9: a caller label (resource page) still names the button and the dialog link', () => {
  const page = read(
    'features/resource/components/resource-components/get-directions.tsx',
  );
  assert.match(page, /text=\{t\('directions_button'\)\}/);
});

test('F12: the tab header bar has a bottom border and a soft shadow', () => {
  const bar = read('features/search/components/results-toolbar-v2.tsx');
  const head = bar.slice(
    bar.indexOf('ref={barRef}'),
    bar.lastIndexOf('data-testid="results-bar"'),
  );
  assert.match(head, /border-b/);
  assert.match(head, /shadow-sm/);
});

test('F13: None of these sits on the action row from the none_of_these flag, not from an answer label', () => {
  const guide = read('shared/components/search/search-guide.tsx');
  assert.doesNotMatch(guide, /isNoneOption|noneAnswer/);
  assert.match(
    guide,
    /flex flex-1 items-center[^"]*">\s*\{canSayNone && \([\s\S]*?data-testid="guide-none-of-these"/,
  );
  assert.equal(guide.match(/data-testid="guide-none-of-these"/g)?.length, 1);
  const refine = read('features/search/components/search-follow-up.tsx');
  assert.doesNotMatch(refine, /isNoneOption|noneAnswer/);
  assert.match(
    refine,
    /data-testid="show-more-options"[\s\S]*?canSayNone && \([\s\S]*?data-testid="refine-none"/,
  );
  assert.equal(refine.match(/data-testid="refine-none"/g)?.length, 1);
});

test('F14: the emergency phone icon opens its panel on mouse hover', () => {
  const phone = read('features/search/components/emergency-phone.tsx');
  assert.match(phone, /event\.pointerType === 'mouse'/);
  assert.match(phone, /hidden=\{!open && !hovered\}/);
});

test('F18: unfocused search text is one line with an ellipsis', () => {
  const box = read('shared/components/search/search-inline-box.tsx');
  assert.match(
    box,
    /max-h-9[^"]*overflow-hidden[^"]*text-ellipsis[^"]*whitespace-nowrap/,
  );
  assert.match(box, /focus:max-h-40[^"]*focus:whitespace-pre-wrap/);
  assert.match(box, /COLLAPSE_SCROLL_PX/);
});

test('F18: scrolling an inner results panel past the limit collapses the box', () => {
  const tracker = scrollDistanceTracker(40);
  const page = {};
  const panel = {};
  tracker.seed(page, 0);
  assert.equal(tracker.passed(panel, 900), false);
  assert.equal(tracker.passed(panel, 930), false);
  assert.equal(tracker.passed(panel, 960), true);
});

test('F18: page scroll counts from the focus position, as before', () => {
  const tracker = scrollDistanceTracker(40);
  const page = {};
  tracker.seed(page, 100);
  assert.equal(tracker.passed(page, 130), false);
  assert.equal(tracker.passed(page, 150), true);
});

test('F18: the box listens to scroll from any scroller, not only the window', () => {
  const box = read('shared/components/search/search-inline-box.tsx');
  const hook = read(
    'shared/components/search/use-collapse-on-outside-interaction.ts',
  );
  assert.match(box, /useCollapseOnOutsideInteraction\(/);
  assert.match(
    hook,
    /document\.addEventListener\('scroll', onScroll, CAPTURE\)/,
  );
  assert.match(hook, /const CAPTURE = \{ capture: true/);
  assert.doesNotMatch(hook, /window\.addEventListener\('scroll'/);
});

test('F19: the crisis question has a soft red outline, not slate or orange', () => {
  const html = renderToStaticMarkup(
    createElement(EmergencyBox, {
      prompt: {
        title: 'Is anyone in danger right now?',
        actions: [
          {
            label: 'No',
            testId: 'no',
            params: new URLSearchParams(),
            onClick: () => undefined,
          },
        ],
      },
    }),
  );
  assert.match(html, /border-\[#d98c8c\] bg-white/);
  assert.doesNotMatch(html, /\bslate-|orange/);
});

test('F12: the sticky results bar covers the results section padding above it', () => {
  const bar = read('features/search/components/results-toolbar-v2.tsx');
  assert.match(bar, /lg:sticky lg:-top-2\.5 lg:-mt-2\.5/);
  const section = read('features/search/components/results-section.tsx');
  assert.match(section, /overflow-y-auto p-2\.5/);
});

test('F14: a click closes the emergency panel even while the mouse hovers', () => {
  const phone = read('features/search/components/emergency-phone.tsx');
  assert.match(phone, /onClick=\{\(\) => \{\s*setHovered\(false\);/);
});

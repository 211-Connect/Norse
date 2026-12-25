import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  goesAboveResults,
  startsClosed,
} from '../src/app/(app)/features/search/v2/v2-contract';
import { resolveViewMode } from '../src/app/(app)/shared/utils/view-mode';

const APP = 'src/app/(app)/';
const read = (path: string) => readFileSync(APP + path, 'utf8');

test('expert view needs the client switch, a signed-in person and a computer', () => {
  for (const clientEnabled of [true, false])
    for (const signedIn of [true, false])
      for (const computer of [true, false])
        assert.equal(
          resolveViewMode({ clientEnabled, signedIn, computer }),
          clientEnabled && signedIn && computer ? 'expert' : 'simple',
        );
});

test('expert view starts need and urgency questions closed', () => {
  const need = { type: 'need', placement: 'before_results' } as const;
  const urgency = { type: 'urgency', placement: 'before_results' } as const;
  assert.equal(startsClosed(need, false, 'expert'), true);
  assert.equal(startsClosed(urgency, false, 'expert'), true);
  assert.equal(startsClosed(need, false, 'simple'), false);
  assert.equal(goesAboveResults(need, false), true);
});

test('emergency and crisis questions do not change in the expert view', () => {
  assert.equal(startsClosed({ type: 'emergency' }, false, 'expert'), false);
  assert.equal(startsClosed({ type: 'need' }, true, 'expert'), false);
});

test('the question card hides its answers while it starts closed', () => {
  const card = read('features/search/components/search-follow-up.tsx');
  assert.match(card, /startsClosed\(v2, view !== 'none', viewMode\)/);
  assert.match(card, /!closedAtStart &&\s+goesAboveResults\(v2,/);
  assert.match(card, /answersHidden = folded \|\| \(closedAtStart && strip\);/);
  assert.match(card, /answersHidden && 'hidden'/);
});

test('a question with hidden answers offers no button that submits them', () => {
  const card = read('features/search/components/search-follow-up.tsx');
  assert.match(card, /picks\.length > 0 && !answersHidden && \(/);
});

test('one provider reads the client switch and the session', () => {
  const provider = read('shared/context/view-mode-provider.tsx');
  assert.match(provider, /featureFlags\?\.enableExpertView/);
  assert.match(provider, /session && !session\.error/);
  assert.match(read('shared/components/providers.tsx'), /<ViewModeProvider>/);
});

test('before the width is read, the server device type stands in for it', () => {
  const provider = read('shared/context/view-mode-provider.tsx');
  assert.match(provider, /useMeasuredBreakpoint\(EXPERT_VIEW_MIN_WIDTH\)/);
  assert.match(provider, /computer = wide \?\? isDesktop/);
});

test('in the expert view the place line wraps instead of cutting the name', () => {
  const box = read('shared/components/search/search-inline-box.tsx');
  assert.match(box, /group-data-\[view=expert\]\/view:flex-wrap/);
});

test('the Spanish button says that it clears the filters', () => {
  const es = readFileSync('public/locales/es/page-search.json', 'utf8');
  assert.equal(JSON.parse(es).clear_filters, 'Borrar filtros');
});

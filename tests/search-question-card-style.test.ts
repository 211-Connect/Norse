import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string) =>
  readFileSync(path.join(ROOT, 'src/app/(app)', file), 'utf8');

const guide = read('shared/components/search/search-guide.tsx');
const refine = read('features/search/components/search-follow-up.tsx');

const optionCard = refine.slice(
  refine.indexOf('export function OptionCard'),
  refine.indexOf('export const QUESTION_STYLES'),
);

test('question boxes share the result card surface', () => {
  assert.match(refine, /export const QUESTION_TINT = 'bg-white';/);
  assert.match(refine, /CARD_SURFACE,\s*'flex flex-col gap-2 px-2 py-3/);
  assert.match(guide, /CARD_SURFACE,\s*'flex flex-col gap-3 p-3'/);
  assert.doesNotMatch(refine + guide, /border-primary\/25|BLOCKING_CARD/);
  assert.match(refine, /card: 'border-red-700'/);
  assert.match(guide, /data-testid="guide-question-box"/);
});

test('an answer is light grey with a slightly darker border and a hover', () => {
  assert.match(
    optionCard,
    /border border-gray-300 bg-gray-100 hover:bg-gray-200/,
  );
  assert.doesNotMatch(optionCard, /shadow/);
});

test('/find shows the answers in two columns', () => {
  assert.match(guide, /onPage\s*\?\s*'grid grid-cols-2 /);
});

test('/find has no payoff line', () => {
  assert.doesNotMatch(guide, /find-payoff|v2_answer_payoff/);
});

test('a tick changes only the check box', () => {
  assert.doesNotMatch(guide + refine, /\bPICKED\b/);
});

test('the check box sits at the top left of the answer', () => {
  assert.match(guide, /items-start gap-3 rounded-lg/);
  assert.match(refine, /'items-start gap-2'/);
});

test('one info button per question explains every answer', () => {
  assert.equal(guide.match(/<AnswersInfo/g)?.length, 1);
  assert.equal(refine.match(/<AnswersInfo/g)?.length, 1);
  assert.doesNotMatch(optionCard, /Info/);
});

test('the info popover dims the page only a little', () => {
  assert.match(refine, /overlayClassName="bg-black\/20 backdrop-blur-none"/);
});

test('the info popover appears centred, with no fly-in', () => {
  assert.match(refine, /flyIn=\{false\}/);
  const dialog = read('shared/components/ui/dialog.tsx');
  assert.match(dialog, /flyIn &&\s*'[^']*slide-in-from-top/);
});

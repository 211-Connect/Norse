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

test('question cards are white', () => {
  assert.match(refine, /const BLOCKING_CARD = 'border-blue-600 bg-white'/);
  assert.match(refine, /card: 'border-blue-200 bg-white'/);
  assert.match(refine, /card: 'border-red-700 bg-white'/);
});

test('an answer is borderless on white with a small shadow', () => {
  assert.match(optionCard, /bg-white/);
  assert.match(optionCard, /shadow-\[/);
  assert.doesNotMatch(optionCard, /\bborder\b/);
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

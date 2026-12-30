import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const APP = 'src/app/(app)';

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sources(join(dir, entry.name))
      : /\.tsx?$/.test(entry.name)
        ? [join(dir, entry.name)]
        : [],
  );

test('no component translates outside the provider that it renders itself', () => {
  const outside = sources(APP).filter((file) => {
    const code = readFileSync(file, 'utf8');
    return (
      code.includes('<TranslationsProvider') && /useTranslation\(/.test(code)
    );
  });
  assert.deepEqual(outside, []);
});

test('the new-tab warning is a separate word in every name that carries it', () => {
  const glued = sources(APP).filter((file) =>
    /\}\$\{t\('(common:)?ui\.new_tab'/.test(readFileSync(file, 'utf8')),
  );
  assert.deepEqual(glued, []);
});

test('a message kept in state is translated, never an English sentence', () => {
  const written = sources(APP).filter((file) =>
    /(setNoted\(|searchLocationValidationError:)\s*'[A-Z]/.test(
      readFileSync(file, 'utf8'),
    ),
  );
  assert.deepEqual(written, []);
});

test('the place step asks its question in the language of the page', () => {
  const step = readFileSync(
    `${APP}/features/search/components/results-place-step.tsx`,
    'utf8',
  );
  assert.match(step, /t\('ui\.guide\.where'/);
  assert.match(step, /t\('ui\.guide\.need_location'/);
});

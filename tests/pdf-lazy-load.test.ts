import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const SRC = path.resolve(import.meta.dirname, '../src');
const EXTENSIONS = ['.ts', '.tsx', '/index.ts', '/index.tsx'];
const PDF_PACKAGE = '@react-pdf/';

function resolveLocal(specifier: string, fromFile: string): string | null {
  let base: string;
  if (specifier.startsWith('@/')) base = path.join(SRC, specifier.slice(2));
  else if (specifier.startsWith('.'))
    base = path.resolve(path.dirname(fromFile), specifier);
  else return null;
  if (existsSync(base) && statSync(base).isFile()) return base;
  const match = EXTENSIONS.map((ext) => base + ext).find((p) => existsSync(p));
  return match ?? null;
}

function stripComments(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function isTypeOnly(clause: string): boolean {
  if (/^type\s/.test(clause)) return true;
  const named = clause.match(/^\{([\s\S]*)\}$/);
  if (!named) return false;
  const parts = named[1]
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 0 && parts.every((p) => p.startsWith('type '));
}

function staticImports(file: string): string[] {
  const code = stripComments(readFileSync(file, 'utf8'));
  const found: string[] = [];
  const importFrom =
    /(?:^|\n)\s*(?:import|export)\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g;
  for (const m of code.matchAll(importFrom)) {
    if (!isTypeOnly(m[1].trim())) found.push(m[2]);
  }
  for (const m of code.matchAll(/(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g))
    found.push(m[1]);
  return found;
}

function pdfImportChain(entry: string): string[] | null {
  const parent = new Map<string, string>();
  const queue = [entry];
  const seen = new Set(queue);
  while (queue.length) {
    const file = queue.shift()!;
    for (const spec of staticImports(file)) {
      if (spec.startsWith(PDF_PACKAGE)) {
        const chain = [spec, file];
        let cur = file;
        while (parent.has(cur)) chain.push((cur = parent.get(cur)!));
        return chain.reverse().map((p) => path.relative(SRC, p) || p);
      }
      const next = resolveLocal(spec, file);
      if (next && !seen.has(next) && /\.tsx?$/.test(next)) {
        seen.add(next);
        parent.set(next, file);
        queue.push(next);
      }
    }
  }
  return null;
}

const pageEntries = [
  'app/(app)/features/search/components/results-section.tsx',
  'app/(app)/features/resource/components/navigation.tsx',
  'app/(app)/features/favorites/components/favorite-list-actions.tsx',
  'app/(app)/features/favorites/components/local-favorites-section.tsx',
];

for (const entry of pageEntries) {
  test(`${entry} does not load @react-pdf at page load`, () => {
    assert.equal(pdfImportChain(path.join(SRC, entry)), null);
  });
}

test('the print dialog itself still reaches @react-pdf (the walker sees real imports)', () => {
  assert.notEqual(
    pdfImportChain(
      path.join(
        SRC,
        'app/(app)/shared/components/directory-print/print-directory-dialog.tsx',
      ),
    ),
    null,
  );
});

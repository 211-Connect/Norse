import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import ts from 'typescript';

import { pluralFormsFor } from '../bin/plural-forms';

const LOCALES = 'public/locales';
const APP = 'src/app/(app)';
const SEARCH_UI = [
  `${APP}/features/search`,
  `${APP}/features/home`,
  `${APP}/features/error`,
  `${APP}/shared/components`,
];
const SPOKEN_ATTRIBUTES = ['aria-label', 'title', 'placeholder', 'alt'];
const PLURAL = /_(zero|one|two|few|many|other)$/;

type Strings = Record<string, string>;

function flatten(tree: object, prefix = ''): Strings {
  return Object.entries(tree).reduce<Strings>(
    (all, [key, value]) =>
      Object.assign(
        all,
        typeof value === 'object'
          ? flatten(value, `${prefix}${key}.`)
          : { [prefix + key]: value },
      ),
    {},
  );
}

const read = (file: string): Strings =>
  fs.existsSync(file) ? flatten(JSON.parse(fs.readFileSync(file, 'utf8'))) : {};

const namespaces = fs.readdirSync(`${LOCALES}/en`);
const locales = fs.readdirSync(LOCALES).filter((locale) => locale !== 'en');
const english = Object.fromEntries(
  namespaces.map((ns) => [ns, read(`${LOCALES}/en/${ns}`)]),
);

const placeholders = (text: string) =>
  [...new Set(text.match(/\{\{[^}]+\}\}|<\/?\w+\/?>/g))].sort().join();

function wantedKeys(source: Strings, locale: string) {
  return Object.keys(source).flatMap((key) => {
    const stem = key.replace(PLURAL, '');
    const counted = `${stem}_one` in source && `${stem}_other` in source;
    if (!counted) return [{ key, like: key }];
    if (key !== `${stem}_other`) return [];
    return pluralFormsFor(locale).map((form) => ({
      key: `${stem}_${form}`,
      like: key,
    }));
  });
}

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name)
      ? [full]
      : [];
  });
}

function visit(file: string, each: (node: ts.Node) => void) {
  const walk = (node: ts.Node) => {
    each(node);
    ts.forEachChild(node, walk);
  };
  walk(
    ts.createSourceFile(
      file,
      fs.readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    ),
  );
}

const NOT_TRANSLATED = [
  'error-boundary.tsx',
  'matomo-tag-manager-script.tsx',
  '/icons/',
];

const quoted = (node: ts.Node): string[] => {
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isTemplateExpression(node))
    return [node.head.text, ...node.templateSpans.map((s) => s.literal.text)];
  if (ts.isConditionalExpression(node))
    return [...quoted(node.whenTrue), ...quoted(node.whenFalse)];
  if (ts.isBinaryExpression(node)) return quoted(node.right);
  return [];
};

const shown = (node: ts.Node): string[] => {
  if (ts.isJsxText(node)) return [node.text];
  if (ts.isJsxExpression(node) && node.expression) {
    const owner = node.parent;
    const visible =
      !ts.isJsxAttribute(owner) ||
      SPOKEN_ATTRIBUTES.includes(owner.name.getText());
    return visible ? quoted(node.expression) : [];
  }
  if (
    ts.isJsxAttribute(node) &&
    SPOKEN_ATTRIBUTES.includes(node.name.getText()) &&
    node.initializer &&
    ts.isStringLiteral(node.initializer)
  )
    return [node.initializer.text];
  return [];
};

const has = (ns: string, key: string) =>
  Object.keys(english[`${ns}.json`] ?? {}).some(
    (known) => known === key || known.replace(PLURAL, '') === key,
  );

const namespaceNames = (node: ts.Node): string[] => {
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isArrayLiteralExpression(node))
    return node.elements.flatMap(namespaceNames);
  return [];
};

describe('translation files', () => {
  for (const locale of locales) {
    test(`${locale} has every English string, with its placeholders`, () => {
      const wrong = namespaces.flatMap((ns) => {
        const translated = read(`${LOCALES}/${locale}/${ns}`);
        return wantedKeys(english[ns], locale)
          .filter(
            ({ key, like }) =>
              !(key in translated) ||
              (!PLURAL.test(key) &&
                placeholders(translated[key]) !==
                  placeholders(english[ns][like])),
          )
          .map(({ key }) => `${ns} ${key}`);
      });
      assert.deepEqual(wrong, []);
    });
  }
});

describe('text in code', () => {
  test('every t() key is in a namespace its file loads', () => {
    const missing = sourceFiles(APP).flatMap((file) => {
      const loaded: string[] = [];
      const calls: ts.CallExpression[] = [];
      visit(file, (node) => {
        if (!ts.isCallExpression(node)) return;
        const name = node.expression.getText();
        if (/^(i18n\.)?t([A-Z]\w*)?$/.test(name)) calls.push(node);
        if (name === 'useTranslation' || name === 'initTranslations') {
          loaded.push(...node.arguments.flatMap(namespaceNames));
        }
      });
      return calls.flatMap((call) => {
        const [key, ...options] = call.arguments;
        if (!key || !ts.isStringLiteralLike(key)) return [];
        const [name, prefix] = key.text.split(':').reverse();
        const named = [
          prefix,
          ...options.map((o) => /\bns: '([\w-]+)'/.exec(o.getText())?.[1]),
        ].filter((ns): ns is string => Boolean(ns));
        const searched = named.length ? named : loaded;
        return !searched.length || searched.some((ns) => has(ns, name))
          ? []
          : [`${file} ${key.text}`];
      });
    });
    assert.deepEqual(missing, []);
  });

  test('search screens have no words written in the markup', () => {
    const written: string[] = [];
    const files = SEARCH_UI.flatMap(sourceFiles).filter(
      (file) => !NOT_TRANSLATED.some((part) => file.includes(part)),
    );
    for (const file of files) {
      visit(file, (node) => {
        for (const text of shown(node)) {
          if (/[A-Z][a-z]{2,}|[a-z]{3,} [a-z]{2,}/.test(text)) {
            written.push(`${file}: ${text.trim().replace(/\s+/g, ' ')}`);
          }
        }
      });
    }
    assert.deepEqual(written, []);
  });
});

#!/usr/bin/env ts-node

import fs from 'fs';
import path from 'path';
import { dirname } from 'path';
import { fileURLToPath } from 'url';

import { defaultLocale, locales } from '../src/payload/i18n/locales';
import { batchTranslate } from '../src/payload/services/translationService';
import type { BatchTranslationInput } from '../src/payload/services/translationService';
import { missingPluralForms } from './plural-forms';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

interface TranslationStats {
  locale: string;
  file: string;
  translated: number;
  placeholdersFixed: number;
  preserved: number;
  total: number;
}

const FILE_BLACKLIST = new Set([
  'categories.json',
  'dynamic.json',
  'suggestions.json',
]);

type NestedObject = { [key: string]: string | NestedObject };

const PLACEHOLDER_REGEX = /{{\s*[^{}]+\s*}}/g;

interface MaskedText {
  text: string;
  placeholders: string[];
}

function extractPlaceholders(text: string): string[] {
  return text.match(PLACEHOLDER_REGEX) ?? [];
}

/**
 * Replace placeholders with sentinel values before translation.
 */
function maskPlaceholders(text: string): MaskedText {
  const placeholders: string[] = [];
  const maskedText = text.replace(PLACEHOLDER_REGEX, (match) => {
    const index = placeholders.push(match) - 1;
    return `@@__PH_${index}__@@`;
  });

  return { text: maskedText, placeholders };
}

/**
 * Restore sentinel values to original placeholders after translation. Some
 * languages come back with an "@" or "_" lost or spaced out
 * ("@__PH_0__@@", "@@__PH_0__ @ @").
 */
function unmaskPlaceholders(text: string, placeholders: string[]): string {
  return text.replace(
    /@\s*@?\s*_*PH_(\d+)_*\s*@(?:\s*@)?/g,
    (match, rawIndex) => {
      const index = Number(rawIndex);
      return Number.isInteger(index) && placeholders[index]
        ? placeholders[index]
        : match;
    },
  );
}

/**
 * Ensures placeholder tokens in translated text exactly match source text.
 */
function alignPlaceholders(source: string, target: string): string {
  const sourcePlaceholders = extractPlaceholders(source);

  if (sourcePlaceholders.length === 0) {
    return target;
  }

  const normalizedTarget = target
    .replace(/\{\s+\{/g, '{{')
    .replace(/\}\s+\}/g, '}}');

  // All there: keep the translation's own order. Many languages put the
  // area before the guide ("{{guide}} in {{area}}").
  const targetPlaceholders = extractPlaceholders(normalizedTarget);
  if (
    [...targetPlaceholders].sort().join() ===
    [...sourcePlaceholders].sort().join()
  ) {
    return normalizedTarget;
  }

  let index = 0;

  let aligned = normalizedTarget.replace(PLACEHOLDER_REGEX, (match) => {
    if (index < sourcePlaceholders.length) {
      const replacement = sourcePlaceholders[index];
      index++;
      return replacement;
    }

    return match;
  });

  if (index < sourcePlaceholders.length) {
    const missing = sourcePlaceholders.slice(index).join(' ');
    aligned = `${aligned.trimEnd()} ${missing}`.trim();
  }

  return aligned;
}

/**
 * Flattens nested JSON object into dot-notation keys
 */
function flatten(obj: NestedObject, prefix = ''): Record<string, string> {
  const result: Record<string, string> = {};

  for (const [key, value] of Object.entries(obj)) {
    const newKey = prefix ? `${prefix}.${key}` : key;

    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, flatten(value, newKey));
    } else {
      result[newKey] = String(value);
    }
  }

  return result;
}

/**
 * Converts flattened object back to nested structure
 */
function unflatten(obj: Record<string, string>): NestedObject {
  const result: NestedObject = {};

  for (const [key, value] of Object.entries(obj)) {
    const keys = key.split('.');
    let current: NestedObject = result;

    for (let i = 0; i < keys.length - 1; i++) {
      const k = keys[i];
      if (!(k in current)) {
        current[k] = {};
      }
      current = current[k] as NestedObject;
    }

    current[keys[keys.length - 1]] = value;
  }

  return result;
}
/**
 * Load JSON file safely
 */
function loadJsonFile(filePath: string): NestedObject {
  if (!fs.existsSync(filePath)) {
    return {};
  }

  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(content) as NestedObject;
  } catch (error) {
    console.warn(`⚠️  Failed to parse ${filePath}:`, error);
    return {};
  }
}

/**
 * Find all missing keys in target compared to source
 */
function findMissingKeys(
  source: Record<string, string>,
  target: Record<string, string>,
): string[] {
  const missing: string[] = [];

  for (const key of Object.keys(source)) {
    if (!(key in target) || !target[key] || target[key].trim() === '') {
      missing.push(key);
    }
  }

  return missing;
}

/**
 * Sync translations for a single file across all locales
 */
async function syncTranslationFile(
  fileName: string,
  localesDir: string,
  targetLocales: string[],
  onlyKey?: string,
): Promise<TranslationStats[]> {
  const stats: TranslationStats[] = [];

  // Load English source file
  const enPath = path.join(localesDir, defaultLocale, fileName);
  if (!fs.existsSync(enPath)) {
    console.warn(`⚠️  Source file not found: ${fileName}`);
    return stats;
  }

  const enData = loadJsonFile(enPath);
  const flatEnData = Object.fromEntries(
    Object.entries(flatten(enData)).filter(
      ([key]) => !onlyKey || key === onlyKey,
    ),
  );
  if (onlyKey && Object.keys(flatEnData).length === 0) {
    throw new Error(`${fileName} has no English key "${onlyKey}"`);
  }

  console.log(`\n📄 Processing ${fileName}...`);
  console.log(`   Found ${Object.keys(flatEnData).length} keys in English`);

  // Process each target locale
  for (const locale of targetLocales) {
    const localePath = path.join(localesDir, locale, fileName);
    const existingData = loadJsonFile(localePath);
    const flatExistingData = flatten(existingData);

    let placeholdersFixed = 0;

    for (const [key, sourceValue] of Object.entries(flatEnData)) {
      const currentValue = flatExistingData[key];

      if (typeof currentValue !== 'string' || currentValue.trim() === '') {
        continue;
      }

      const alignedValue = alignPlaceholders(sourceValue, currentValue);
      if (alignedValue !== currentValue) {
        flatExistingData[key] = alignedValue;
        placeholdersFixed++;
      }
    }

    // Find missing keys
    const missingKeys = findMissingKeys(flatEnData, flatExistingData);

    const formsMissing = Object.keys(
      missingPluralForms(flatEnData, flatExistingData, locale),
    ).length;

    if (
      missingKeys.length === 0 &&
      placeholdersFixed === 0 &&
      formsMissing === 0
    ) {
      console.log(`   ✅ ${locale}: Already complete`);
      stats.push({
        locale,
        file: fileName,
        translated: 0,
        placeholdersFixed: 0,
        preserved: Object.keys(flatExistingData).length,
        total: Object.keys(flatEnData).length,
      });
      continue;
    }

    if (missingKeys.length > 0) {
      console.log(
        `   🔄 ${locale}: Translating ${missingKeys.length} missing keys...`,
      );
    } else if (placeholdersFixed > 0) {
      console.log(
        `   🔧 ${locale}: Fixing ${placeholdersFixed} placeholder value(s)...`,
      );
    }

    // Prepare batch translation inputs, filtering out empty strings
    const translationInputs: BatchTranslationInput[] = [];
    const emptyKeys: string[] = [];
    const placeholderMap = new Map<string, string[]>();

    for (const key of missingKeys) {
      const text = flatEnData[key];
      if (!text || text.trim() === '') {
        // Empty strings don't need translation
        flatExistingData[key] = '';
        emptyKeys.push(key);
      } else {
        const masked = maskPlaceholders(text);
        placeholderMap.set(key, masked.placeholders);
        translationInputs.push({
          id: key,
          text: masked.text,
          targetLocale: locale,
        });
      }
    }

    let translatedCount = 0;

    // Only translate if there are non-empty strings
    if (translationInputs.length > 0) {
      // Translate in batches
      const batchSize = 100;
      const batches: BatchTranslationInput[][] = [];
      for (let i = 0; i < translationInputs.length; i += batchSize) {
        batches.push(translationInputs.slice(i, i + batchSize));
      }

      for (const batch of batches) {
        const results = await batchTranslate('google', batch);

        for (const result of results) {
          if (result.id) {
            const placeholders = placeholderMap.get(result.id) ?? [];
            const unmaskedValue = unmaskPlaceholders(
              result.translatedText,
              placeholders,
            );
            flatExistingData[result.id] = alignPlaceholders(
              flatEnData[result.id],
              unmaskedValue,
            );
            translatedCount++;
          }
        }
      }
    }

    // Ensure all keys from English exist (even if translation failed)
    for (const key of Object.keys(flatEnData)) {
      if (!(key in flatExistingData)) {
        flatExistingData[key] = flatEnData[key]; // Fallback to English
      }
    }

    // Plural forms English does not have (few, many...), from `_other`
    const pluralForms = missingPluralForms(
      flatEnData,
      flatExistingData,
      locale,
    );
    Object.assign(flatExistingData, pluralForms);
    if (Object.keys(pluralForms).length > 0) {
      console.log(
        `   ➕ ${locale}: Copied ${Object.keys(pluralForms).length} plural form(s) from "_other"; check their grammar`,
      );
    }

    // Write updated file
    const unflattenedData = unflatten(flatExistingData);
    const localeDir = path.join(localesDir, locale);

    if (!fs.existsSync(localeDir)) {
      fs.mkdirSync(localeDir, { recursive: true });
    }

    fs.writeFileSync(
      localePath,
      JSON.stringify(unflattenedData, null, 2) + '\n',
    );

    stats.push({
      locale,
      file: fileName,
      translated: translatedCount,
      placeholdersFixed,
      preserved: Object.keys(flatExistingData).length - translatedCount,
      total: Object.keys(flatEnData).length,
    });

    const emptyCount = emptyKeys.length;
    if (emptyCount > 0 || placeholdersFixed > 0) {
      console.log(
        `   ✅ ${locale}: Translated ${translatedCount} keys, ${emptyCount} empty, ${placeholdersFixed} placeholders fixed`,
      );
    } else {
      console.log(`   ✅ ${locale}: Translated ${translatedCount} keys`);
    }
  }

  return stats;
}

/**
 * Main sync function. Arguments limit it to files or single keys:
 * `npm run sync-translations -- guides.json common.json:header.search`
 */
async function syncAllTranslations() {
  const localesDir = path.resolve(__dirname, '../public/locales');

  // Get all English files
  const enDir = path.join(localesDir, defaultLocale);
  const enFiles = fs
    .readdirSync(enDir)
    .filter((file) => file.endsWith('.json') && !FILE_BLACKLIST.has(file));

  const only = process.argv.slice(2).map((arg) => {
    const [file, key] = arg.split(':');
    if (!enFiles.includes(file)) {
      throw new Error(`No English file to sync: ${file}`);
    }
    return { file, key };
  });
  const targets: { file: string; key?: string }[] =
    only.length > 0 ? only : enFiles.map((file) => ({ file }));

  // Get target locales (exclude English)
  const targetLocales = locales.filter((locale) => locale !== defaultLocale);

  console.log('🌍 Starting translation sync...');
  console.log(`📁 Source: ${targets.length} files in English`);
  console.log(`🎯 Target: ${targetLocales.length} locales`);

  const allStats: TranslationStats[] = [];

  // Process each file
  for (const { file, key } of targets) {
    const stats = await syncTranslationFile(
      file,
      localesDir,
      targetLocales,
      key,
    );
    allStats.push(...stats);
  }

  // Print summary
  console.log('\n' + '='.repeat(60));
  console.log('📊 TRANSLATION SUMMARY');
  console.log('='.repeat(60));

  const byLocale = allStats.reduce<Record<string, TranslationStats[]>>(
    (acc, stat) => {
      if (!acc[stat.locale]) {
        acc[stat.locale] = [];
      }
      acc[stat.locale].push(stat);
      return acc;
    },
    {},
  );

  for (const [locale, stats] of Object.entries(byLocale)) {
    const totalTranslated = stats.reduce((sum, s) => sum + s.translated, 0);
    const totalPlaceholdersFixed = stats.reduce(
      (sum, s) => sum + s.placeholdersFixed,
      0,
    );
    const totalPreserved = stats.reduce((sum, s) => sum + s.preserved, 0);

    console.log(`\n${locale}:`);
    console.log(`  🆕 New translations: ${totalTranslated}`);
    console.log(`  🔧 Placeholders fixed: ${totalPlaceholdersFixed}`);
    console.log(`  ♻️  Preserved existing: ${totalPreserved}`);
    console.log(`  📄 Files processed: ${stats.length}`);
  }

  const grandTotal = allStats.reduce((sum, s) => sum + s.translated, 0);
  console.log('\n' + '='.repeat(60));
  console.log(`✨ Total new translations: ${grandTotal}`);
  console.log('='.repeat(60) + '\n');
}

// Run the script
syncAllTranslations()
  .then(() => {
    console.log('✅ Translation sync completed successfully.');
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ Translation sync failed:', error);
    process.exit(1);
  });

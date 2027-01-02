import { createLogger } from '@/lib/logger';
import { FacetWithTranslation } from '@/types/resource';

const log = createLogger('toFacetsWithTranslation');

type FacetTerms = string[] | Record<string, string[]>;

type FacetDefinitions = Record<string, Record<string, string>>;

function termsByLanguage(terms: FacetTerms, locale: string) {
  if (Array.isArray(terms)) return { local: terms, english: terms };
  const listOf = (language: string) =>
    Array.isArray(terms?.[language]) ? terms[language] : [];
  return { local: listOf(locale), english: listOf('en') };
}

export function transformFacetsToArray(
  sourceFacets: Record<string, FacetTerms> | null | undefined,
  facetDefinitions: FacetDefinitions,
  locale: string,
): FacetWithTranslation[] {
  if (!sourceFacets || typeof sourceFacets !== 'object') {
    return [];
  }

  const result: FacetWithTranslation[] = [];

  try {
    for (const [taxonomyCode, terms] of Object.entries(sourceFacets)) {
      const definition = facetDefinitions[taxonomyCode];
      const taxonomyNameEn = definition?.en;
      const taxonomyName = definition?.[locale] || definition?.en;
      const { local: currentLocaleTerms, english: englishTerms } =
        termsByLanguage(terms, locale);

      const maxLength = Math.max(
        currentLocaleTerms.length,
        englishTerms.length,
      );

      for (let i = 0; i < maxLength; i++) {
        const termName = currentLocaleTerms[i] || englishTerms[i] || '';
        const termNameEn = englishTerms[i] || currentLocaleTerms[i] || '';

        if (termName || termNameEn) {
          result.push({
            code: termNameEn,
            taxonomyName: taxonomyName || taxonomyNameEn || taxonomyCode,
            taxonomyNameEn: taxonomyNameEn || taxonomyName || taxonomyCode,
            termName: termName,
            termNameEn: termNameEn,
            taxonomyCode,
          });
        }
      }
    }
  } catch (error) {
    log.error({ err: error }, 'Error transforming facets');
    return [];
  }

  return result;
}

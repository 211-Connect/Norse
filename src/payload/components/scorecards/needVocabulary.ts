import commonEn from '../../../../public/locales/en/common.json';
import suneNeeds from './sune-v1-needs.json';

export type NeedDefinition = {
  code: string;
  name: string;
  description: string;
};

export type NeedVocabulary = {
  codeLabel: string;
  needs: NeedDefinition[];
};

type CommonNeedsDictionary = Record<
  string,
  {
    name?: string;
    description?: string;
    displayDescription?: string;
  }
>;

const legacyNeeds: NeedDefinition[] = Object.entries(
  ((commonEn as { needs?: CommonNeedsDictionary }).needs ??
    {}) as CommonNeedsDictionary,
)
  .map(([code, value]) => ({
    code,
    name: value.name ?? code,
    description: value.displayDescription ?? '',
  }))
  .sort((left, right) => left.code.localeCompare(right.code));

export const LEGACY_NEED_VOCABULARY: NeedVocabulary = {
  codeLabel: 'UWWW',
  needs: legacyNeeds,
};

export const SUNE_NEED_VOCABULARY: NeedVocabulary = {
  codeLabel: 'SUNE',
  needs: suneNeeds,
};

function usesAnyCode(
  weights: Record<string, number>,
  vocabulary: NeedVocabulary,
): boolean {
  return vocabulary.needs.some((need) => need.code in weights);
}

export function selectNeedVocabulary(
  storedWeights: Record<string, number> | undefined,
  v2ApiEnabled: boolean,
): NeedVocabulary {
  const weights = storedWeights ?? {};
  const stored = [SUNE_NEED_VOCABULARY, LEGACY_NEED_VOCABULARY].find(
    (vocabulary) => usesAnyCode(weights, vocabulary),
  );

  if (stored) {
    return stored;
  }

  return v2ApiEnabled ? SUNE_NEED_VOCABULARY : LEGACY_NEED_VOCABULARY;
}

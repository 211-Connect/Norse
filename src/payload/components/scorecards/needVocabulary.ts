import commonEn from '../../../../public/locales/en/common.json';
import suneNeeds from './sune-v1-needs.json';

export type NeedDefinition = {
  code: string;
  name: string;
  description: string;
};

export type NeedVocabulary = {
  codeLabel: string;
  seedOwner: string;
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
  seedOwner: 'default',
  needs: legacyNeeds,
};

export const SUNE_NEED_VOCABULARY: NeedVocabulary = {
  codeLabel: 'SUNE',
  seedOwner: 'sune-v1',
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

export function isSeedScorecard(owner: string | undefined): boolean {
  return [LEGACY_NEED_VOCABULARY, SUNE_NEED_VOCABULARY].some(
    (vocabulary) => vocabulary.seedOwner === owner,
  );
}

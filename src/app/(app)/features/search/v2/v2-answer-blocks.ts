import type {
  V2LocationRegion,
  V2LocationUsed,
  V2Notice,
  V2Response,
} from './v2-contract';

export type V2AnswerPlace = {
  name: string;
  id: string;
  type: string;
  lat: number | null;
  lng: number | null;
  used: boolean;
};

export type V2LocationBlock = {
  typed: V2AnswerPlace[];
  selected: V2AnswerPlace[];
  replaced?: V2AnswerPlace;
};

export type V2NewBlocks = {
  location?: V2LocationBlock;
  notices?: V2Notice[];
};

type LegacyBlocks = Pick<
  V2Response,
  | 'location_used'
  | 'location_note'
  | 'weak_match'
  | 'nearby'
  | 'need_tabs_failed'
>;

const hasCode = (notices: V2Notice[], code: string) =>
  notices.some((notice) => notice.code === code);

export const isPartialAnswer = (
  answer: Pick<V2Response, 'notices'> | null | undefined,
): boolean => hasCode(answer?.notices ?? [], 'partial_results');

const NAME_WITH_STATE = /^(.*), ([A-Z]{2})$/;

const regionOf = ({
  id,
  type,
  name,
  lat,
  lng,
}: V2AnswerPlace): V2LocationRegion => {
  const [, town, state] = NAME_WITH_STATE.exec(name) ?? [];
  return {
    id,
    ...(type && { type }),
    name: town ?? name,
    ...(state && { state }),
    ...(lat !== null && lng !== null && { centroid: { lat, lng } }),
  };
};

const placeBlocksOf = (
  { typed, selected, replaced }: V2LocationBlock,
  townLookupFailed: boolean,
): Pick<LegacyBlocks, 'location_used' | 'location_note'> => {
  const applied = typed.find((place) => place.used);
  const offered = typed.filter((place) => !place.used);
  const source: V2LocationUsed['source'] = applied
    ? 'query'
    : selected.length
      ? 'request'
      : 'none';
  return {
    location_used: {
      source,
      ...(applied && { region: regionOf(applied) }),
      ...(townLookupFailed && { town_lookup_failed: true as const }),
    },
    ...(offered.length && {
      location_note: {
        type: 'offer' as const,
        options: offered.map((place) => ({ region: regionOf(place) })),
      },
    }),
    ...(replaced && {
      location_note: {
        type: 'offer' as const,
        reason: 'replaced' as const,
        options: [{ region: regionOf(replaced) }],
      },
    }),
  };
};

export function legacyBlocksOf(blocks: V2NewBlocks): Partial<LegacyBlocks> {
  const { location, notices = [] } = blocks;
  return {
    ...(location &&
      placeBlocksOf(location, hasCode(notices, 'town_lookup_failed'))),
    ...(hasCode(notices, 'weak_match') && { weak_match: true }),
    ...(hasCode(notices, 'no_nearby_results') && { nearby: 'none' as const }),
    ...(hasCode(notices, 'need_tabs_failed') && {
      need_tabs_failed: true as const,
    }),
  };
}

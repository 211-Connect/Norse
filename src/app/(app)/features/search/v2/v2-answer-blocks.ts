import type {
  V2LocationNote,
  V2LocationRegion,
  V2LocationUsed,
  V2Response,
} from './v2-contract';

export type V2AnswerNotice = { code: string; text?: string };

export type V2UnderstoodBlock = {
  query: string | null;
  taxonomy?: unknown;
  needs: {
    code: string;
    source: 'caller' | 'inferred';
    state: 'use' | 'ask';
    confidence?: number;
    description?: string;
  }[];
  urgency: V2Response['intent']['urgency'];
};

export type V2LocationBlock = {
  name: string;
  source: 'typed_in_query' | 'region' | 'coords' | 'none';
  lat: number | null;
  lng: number | null;
  areas: { type: string; id: string }[];
  note?: V2LocationNote;
};

export type V2NewBlocks = {
  understood?: V2UnderstoodBlock;
  location?: V2LocationBlock;
  notices?: V2AnswerNotice[];
};

type LegacyBlocks = Pick<
  V2Response,
  | 'intent'
  | 'location_used'
  | 'location_note'
  | 'weak_match'
  | 'nearby'
  | 'need_tabs_failed'
>;

export const NO_INTENT: V2Response['intent'] = {
  query: null,
  needs: [],
  urgency: { value: 'U-3', source: 'default', state: 'ask' },
};

const hasCode = (notices: V2AnswerNotice[], code: string) =>
  notices.some((notice) => notice.code === code);

export const intentOf = (
  understood: V2UnderstoodBlock,
): V2Response['intent'] => {
  const { needs, ...rest } = understood;
  return {
    ...rest,
    needs: needs.map(({ code, description: _description, ...need }) => ({
      value: code,
      ...need,
    })),
  };
};

const SOURCE_OF: Record<V2LocationBlock['source'], V2LocationUsed['source']> = {
  typed_in_query: 'query',
  region: 'request',
  coords: 'request',
  none: 'none',
};

const firstAreaOf = (
  location: V2LocationBlock,
): V2LocationRegion | undefined => {
  const area = location.areas[0];
  if (!area) return undefined;
  const point =
    location.lat !== null && location.lng !== null
      ? { centroid: { lat: location.lat, lng: location.lng } }
      : {};
  return { id: area.id, name: location.name, ...point };
};

export const locationUsedOf = (
  location: V2LocationBlock,
  townLookupFailed: boolean,
): V2LocationUsed => {
  const region = firstAreaOf(location);
  return {
    source: SOURCE_OF[location.source],
    ...(region && { region }),
    ...(townLookupFailed && { town_lookup_failed: true as const }),
  };
};

export function legacyBlocksOf(blocks: V2NewBlocks): Partial<LegacyBlocks> {
  const { understood, location, notices } = blocks;
  return {
    ...(understood && { intent: intentOf(understood) }),
    ...(location && {
      location_used: locationUsedOf(
        location,
        hasCode(notices ?? [], 'town_lookup_failed'),
      ),
      ...(location.note && { location_note: location.note }),
    }),
    ...(notices && {
      ...(hasCode(notices, 'weak_match') && { weak_match: true }),
      ...(hasCode(notices, 'no_nearby_results') && {
        nearby: 'none' as const,
      }),
      ...(hasCode(notices, 'need_tabs_failed') && {
        need_tabs_failed: true as const,
      }),
    }),
  };
}

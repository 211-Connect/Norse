export const VIEW_PARAM = 'view';
export const CARD_PARAM = 'card';

const CARD_ID = /^[\w-]{1,64}$/;

type Reader = Pick<URLSearchParams, 'get'> | null;

export function viewFromParams(params: Reader): 'list' | 'map' {
  return params?.get(VIEW_PARAM) === 'map' ? 'map' : 'list';
}

export function cardFromParams(params: Reader): string | null {
  const id = params?.get(CARD_PARAM);
  return id && CARD_ID.test(id) ? id : null;
}

export const isMapShown = ({
  view,
  hasResults,
  wide,
  dangerAsked,
}: {
  view: 'list' | 'map';
  hasResults: boolean;
  wide: boolean;
  dangerAsked: boolean;
}): boolean => view === 'map' && hasResults && (wide || !dangerAsked);

type ViewState = { view?: 'list' | 'map'; card?: string | null };

export function urlWithViewState(search: string, state: ViewState): string {
  const next = new URLSearchParams(search);
  if (state.view !== undefined) {
    if (state.view === 'map') next.set(VIEW_PARAM, 'map');
    else next.delete(VIEW_PARAM);
  }
  if (state.card !== undefined) {
    if (state.card) next.set(CARD_PARAM, state.card);
    else next.delete(CARD_PARAM);
  }
  const text = next.toString();
  return text ? `?${text}` : '';
}

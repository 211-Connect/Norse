export const API_URL = process.env.API_URL;
export const MAPBOX_API_KEY = process.env.NEXT_PUBLIC_MAPBOX_API_KEY;
export const MAPBOX_STYLE_URL = process.env.NEXT_PUBLIC_MAPBOX_STYLE_URL;
export const MAPLIBRE_STYLE_URL = process.env.NEXT_PUBLIC_MAPLIBRE_STYLE_URL;

export const FAVORITES_LIST_ENDPOINT = 'favorite-list';
export const FAVORITES_BASE_ENDPOINT = 'favorite';

// Session ID cookie
export const SESSION_ID = 'session-id';

// Strictly necessary cookies
export const ALLOW_ALL_COOKIES = 'allow-all-cookies'; // required to be able to store user preferences
export const PREV_URL = 'prev-url';

// User preferences
export const USER_PREF_LAYOUT = 'user-pref-layout';
export const USER_PREF_LOCATION = 'user-pref-location';
export const USER_PREF_COORDS = 'user-pref-coords';
export const USER_PREF_THEME = 'user-pref-theme';
export const USER_PREF_DISTANCE = 'user-pref-distance';
export const USER_PREF_COUNTRY = 'user-pref-country';
export const USER_PREF_DISTRICT = 'user-pref-district';
export const USER_PREF_PLACE = 'user-pref-place';
export const USER_PREF_POSTCODE = 'user-pref-postcode';
export const USER_PREF_REGION = 'user-pref-region';
/** The Region id of the saved location, when it is an area (docs/area-search.md). */
export const USER_PREF_REGION_ID = 'user-pref-region-id';
export const USER_PREF_FONT_SIZE = 'user-pref-font-size';

// Accessibility IDs
export const HEADER_ID = 'app-header';
export const SEARCH_STUCK_ATTRIBUTE = 'data-search-stuck';
export const QUESTION_PINNED_ATTRIBUTE = 'data-question-pinned';
export const PHONE_LOGO_BAR_STAYS = false;
export const MAP_TAP_THROUGH_EVENT = 'map-tap-through';
export const HEADER_DESKTOP_ID = 'app-header-desktop';
export const HEADER_MOBILE_ID = 'app-header-mobile';
export const MAIN_CONTENT_ID = 'main-content';
export const SEARCH_DIALOG_ID = 'search-dialog';
export const SEARCH_INPUT_ID = 'search-input';
export const CHANGE_PLACE_INPUT_ID = 'landing-location-input';
export const LOCATION_INPUT_ID = 'location-input';
export const RESULTS_PLACE_INPUT_ID = 'results-place-input';

export const NEW_TAB_WARNING = ' (opens in a new tab)';

export const LOCATION_SEARCH_DEBOUNCE_DELAY = 500;
export const SEARCH_DEBOUNCE_DELAY = 500;
export const FAVORITES_SEARCH_DEBOUNCE_DELAY = 500;

export const FETCH_TIMEOUT = 33_000;

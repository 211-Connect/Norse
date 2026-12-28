/** The `session-id` cookie as the proxy mints it (docs/session-id.md); anything else is not a visitor. */
const SESSION_ID_PATTERN = /^[0-9a-f]{32}$/;

/** No server imports: the page (visit_link) and the route both use it. */
export const isSessionId = (value: string | undefined): value is string =>
  value !== undefined && SESSION_ID_PATTERN.test(value);

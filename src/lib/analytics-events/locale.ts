/**
 * The event's `locale`, as Norse-API reduces the `accept-language` of a search (`searchLocale` in
 * Norse-API's search-event.service.ts; change both together): the first language, the region dropped and
 * a script kept, so a cached showing groups with the search it came from. Browser events use the same form
 * (Norse-API `BROWSER_LOCALE_PATTERN`). No server imports: the browser uses it too.
 *
 *   `es-MX` → `es`    `zh-Hant-TW` → `zh-hant`    none → `en`
 */
export function analyticsLocale(locale: string): string {
  const first = locale.split(',')[0].split(';')[0].trim();
  const [base, second] = first.toLowerCase().split(/[-_]/);
  if (!base) return 'en';
  return second?.length === 4 ? `${base}-${second}` : base;
}

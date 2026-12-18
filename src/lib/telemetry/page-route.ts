import {
  RESERVED_TOPIC_SLUGS,
  SLUG_PATTERN,
} from '../../app/(app)/features/landing-pages/lib/slugs';
import { localeOfPath, routeOfPath } from '../arcjet/request';

/** `route_group` of `norse.page.requests`: Arcjet's route, or `landing`. */
export type PageRouteGroup = ReturnType<typeof routeOfPath> | 'landing';

/**
 * Route group of a page path for the page-request metric. Same as Arcjet's
 * route, except that a path shaped like a landing page
 * (`/{topic}/{place}`, with or without a locale prefix, the topic not a
 * reserved first segment) is `landing` instead of `other`. Shape only: an
 * unknown two-segment path counts as `landing` too, though it is a 404.
 * Arcjet keeps its own routes (rules and their metrics are keyed on them).
 */
export function pageRouteGroup(path: string): PageRouteGroup {
  const route = routeOfPath(path);
  if (route !== 'other') return route;
  const segments = path.split('/').filter(Boolean);
  if (localeOfPath(path)) segments.shift();
  if (segments.length !== 2) return route;
  const [topic, place] = segments;
  if (RESERVED_TOPIC_SLUGS.has(topic)) return route;
  return SLUG_PATTERN.test(topic) && SLUG_PATTERN.test(place)
    ? 'landing'
    : route;
}

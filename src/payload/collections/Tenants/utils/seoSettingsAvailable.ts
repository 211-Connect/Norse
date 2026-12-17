/**
 * Whether the Site's "SEO Settings" group is shown in the CMS.
 *
 * `NEXT_PUBLIC_ALLOW_SEARCH_ENGINES` is the master switch that lets search
 * engines in at all (`shouldBlockCrawlers`). It is `true` only in production
 * builds; dev builds set it to `false`, so there every page is de-indexed and
 * kept behind the emailed-code dev access gate (docs/dev-access-gate.md), and
 * the per-site SEO choices would have no effect. Unlike `DEV_ACCESS_GATE_SECRET`
 * (set on `norse-app` only), this value is baked into the CMS image too, and
 * `NEXT_PUBLIC_` makes it readable in the admin's browser bundle, where field
 * conditions also run.
 */
export function seoSettingsAvailable(): boolean {
  return process.env.NEXT_PUBLIC_ALLOW_SEARCH_ENGINES === 'true';
}

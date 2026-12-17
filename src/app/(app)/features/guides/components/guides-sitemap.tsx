import Link from 'next/link';

import type { GuideSitemapGroup } from '@/app/(app)/features/guides/server/guide-page-data';

const linkClass = 'text-primary underline-offset-2 hover:underline';

type Href = (path: string) => string;
type Area = GuideSitemapGroup['areas'][number];

/**
 * A guide's areas as the topic sitemap lays out places: states, then
 * counties A–Z each with its cities, then cities whose county has no page.
 */
function areaTree(areas: Area[]) {
  const counties = areas.filter((area) => area.type === 'county');
  const countyIds = new Set(counties.map((county) => county.id));
  const cities = areas.filter((area) => area.type === 'place');
  return {
    states: areas.filter((area) => area.type === 'state'),
    counties: counties.map((county) => ({
      county,
      cities: cities.filter((city) => city.countyId === county.id),
    })),
    loose: cities.filter(
      (city) => !city.countyId || !countyIds.has(city.countyId),
    ),
  };
}

function AreaLink({ area, href }: { area: Area; href: Href }) {
  return (
    <Link href={href(area.path)} className={linkClass}>
      {area.name}
    </Link>
  );
}

function Cities({ cities, href }: { cities: Area[]; href: Href }) {
  if (cities.length === 0) return null;
  return (
    <ul className="mt-1 ml-4 flex flex-col gap-1 border-l pl-3">
      {cities.map((city) => (
        <li key={city.id}>
          <AreaLink area={city} href={href} />
        </li>
      ))}
    </ul>
  );
}

/**
 * The HTML sitemap's printable guides (docs/guides.md, "Guide pages"): a
 * link to the Guides page, then each guide with its ready-made area pages,
 * every link visible.
 */
export function GuidesSitemap({
  heading,
  guides,
  href,
}: {
  heading: string;
  guides: GuideSitemapGroup[];
  href: Href;
}) {
  return (
    <section
      className="flex flex-col gap-4"
      aria-labelledby="sitemap-guides"
      data-testid="sitemap-guides"
    >
      <h2 id="sitemap-guides" className="text-xl font-semibold">
        <Link href={href('guides')} className={linkClass}>
          {heading}
        </Link>
      </h2>
      {guides.map((guide) => {
        const { states, counties, loose } = areaTree(guide.areas);
        return (
          <section
            key={guide.id}
            className="flex flex-col gap-2"
            data-testid="sitemap-guide"
          >
            <h3 className="font-semibold">{guide.name}</h3>
            <ul className="flex flex-col gap-1.5 text-sm">
              {states.map((state) => (
                <li key={state.id}>
                  <AreaLink area={state} href={href} />
                </li>
              ))}
              {counties.map(({ county, cities }) => (
                <li key={county.id}>
                  <AreaLink area={county} href={href} />
                  <Cities cities={cities} href={href} />
                </li>
              ))}
              {loose.length > 0 && (
                <li>
                  <Cities cities={loose} href={href} />
                </li>
              )}
            </ul>
          </section>
        );
      })}
    </section>
  );
}

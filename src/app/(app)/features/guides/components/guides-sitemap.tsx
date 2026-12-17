import Link from 'next/link';

import type { GuideSitemapGroup } from '@/app/(app)/features/guides/server/guide-page-data';

const linkClass = 'text-primary underline-offset-2 hover:underline';

/**
 * The HTML sitemap's printable guides (docs/guides.md, "Guide pages"): a
 * link to the Guides page, then each guide with its ready-made area pages.
 * Collapsed sections stay in the HTML, so crawlers see every link.
 */
export function GuidesSitemap({
  heading,
  guides,
  href,
}: {
  heading: string;
  guides: GuideSitemapGroup[];
  href: (path: string) => string;
}) {
  return (
    <section
      className="flex flex-col gap-3"
      aria-labelledby="sitemap-guides"
      data-testid="sitemap-guides"
    >
      <h2 id="sitemap-guides" className="text-xl font-semibold">
        <Link href={href('guides')} className={linkClass}>
          {heading}
        </Link>
      </h2>
      {guides.map((guide) => (
        <details
          key={guide.id}
          className="bg-background rounded-lg border p-4"
          data-testid="sitemap-guide"
        >
          <summary className="cursor-pointer text-lg font-semibold">
            <h3 className="inline">{guide.name}</h3>
          </summary>
          <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {guide.areas.map((area) => (
              <li key={area.id}>
                <Link href={href(area.path)} className={linkClass}>
                  {area.name}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}

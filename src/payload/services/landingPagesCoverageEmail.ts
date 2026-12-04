import { sql } from '@payloadcms/db-postgres';
import type { Payload } from 'payload';

import { regionLabel } from '@/app/(app)/features/landing-pages/lib/plan';
import { localizedLandingHref } from '@/app/(app)/features/landing-pages/lib/slugs';
import { getDeliveryClock } from '@/app/(app)/features/printable-directories/utils/deliveryClock';
import { withOptionalCustomBasePath } from '@/app/(app)/shared/lib/utils';
import { createLogger } from '@/lib/logger';
import type { ResourceDirectory } from '@/payload/payload-types';
import { tenantCanonicalHost } from '@/utils/canonicalHost';

import { landingDb } from './landingPagesDb';

const log = createLogger('landing-pages-coverage-email');

/**
 * The coverage email (docs/landing-pages.md, "Coverage email"): for each
 * Resource Directory with recipients, the live landing pages with fewer
 * results than its minimum, daily, weekly (Mondays) or monthly (the 1st),
 * at about 04:00 America/New_York, after the nightly count. When none is
 * under the minimum it says so. English: admins read it.
 */

export const COVERAGE_EMAIL_HOUR = 4;
/** Rows in the email body; all of them are in the attached CSV above it. */
export const COVERAGE_EMAIL_ROWS = 200;

type Frequency = 'daily' | 'weekly' | 'monthly';

/** Whether a frequency sends on a date (`YYYY-MM-DD` in New York). */
export function isCoverageEmailDue(frequency: Frequency, date: string) {
  if (frequency === 'daily') return true;
  if (frequency === 'monthly') return date.endsWith('-01');
  // Noon UTC is the same calendar day in New York.
  return new Date(`${date}T12:00:00Z`).getUTCDay() === 1;
}

export type UncoveredPage = {
  topic: string;
  place: string;
  count: number;
  url: string | null;
  /** The bigger area visitors are sent to, when the page redirects. */
  redirectsTo: string | null;
};

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const csvCell = (value: string | number) => {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** The CSV of every listed page. */
export function coverageCsv(pages: readonly UncoveredPage[]): string {
  return [
    'Topic,Place,Results,Redirects to,URL',
    ...pages.map((page) =>
      [
        page.topic,
        page.place,
        page.count,
        page.redirectsTo ?? '',
        page.url ?? '',
      ]
        .map(csvCell)
        .join(','),
    ),
  ].join('\n');
}

const P =
  'margin:0 0 16px;font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1f2933';
const CELL =
  'padding:4px 8px;border-bottom:1px solid #e4e7eb;font-family:Arial,sans-serif;font-size:14px;color:#1f2933;text-align:left';

/** Subject and HTML body. */
export function coverageEmail({
  brandName,
  minimum,
  total,
  pages,
  adminUrl,
}: {
  brandName: string;
  minimum: number;
  /** Live pages counted. */
  total: number;
  pages: readonly UncoveredPage[];
  adminUrl: string | null;
}): { subject: string; html: string } {
  const results = minimum === 1 ? 'result' : 'results';
  const subject =
    pages.length === 0
      ? `Landing page coverage: all pages have at least ${minimum} ${results}`
      : `Landing page coverage: ${pages.length} ${
          pages.length === 1 ? 'page' : 'pages'
        } with fewer than ${minimum} ${results}`;

  const intro =
    pages.length === 0
      ? `All ${total.toLocaleString('en-US')} live landing pages of ${escapeHtml(brandName)} have at least ${minimum} ${results}. Nothing is missing.`
      : `${pages.length.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} live landing pages of ${escapeHtml(brandName)} have fewer than ${minimum} ${results}: places where resources for a topic may be missing.`;

  const byTopic = new Map<string, UncoveredPage[]>();
  for (const page of pages.slice(0, COVERAGE_EMAIL_ROWS)) {
    byTopic.set(page.topic, [...(byTopic.get(page.topic) ?? []), page]);
  }
  const tables = [...byTopic].map(
    ([topic, rows]) => `
      <h3 style="margin:24px 0 8px;font-family:Arial,sans-serif;font-size:16px;color:#1f2933">${escapeHtml(topic)}</h3>
      <table style="border-collapse:collapse;width:100%">
        <tr><th style="${CELL}">Place</th><th style="${CELL}">Results</th><th style="${CELL}">Note</th></tr>
        ${rows
          .map(
            (row) => `<tr>
              <td style="${CELL}">${
                row.url
                  ? `<a href="${escapeHtml(row.url)}" style="color:#0b5cad">${escapeHtml(row.place)}</a>`
                  : escapeHtml(row.place)
              }</td>
              <td style="${CELL}">${row.count}</td>
              <td style="${CELL}">${
                row.redirectsTo
                  ? `Visitors go to ${escapeHtml(row.redirectsTo)}`
                  : ''
              }</td>
            </tr>`,
          )
          .join('')}
      </table>`,
  );

  const more =
    pages.length > COVERAGE_EMAIL_ROWS
      ? `<p style="${P}">The first ${COVERAGE_EMAIL_ROWS} are listed here; the attached CSV has all ${pages.length.toLocaleString('en-US')}.</p>`
      : '';
  const footer = adminUrl
    ? `<p style="${P};margin-top:24px;color:#616e7c;font-size:13px">You get this email because your address is a recipient in the Coverage section of the <a href="${escapeHtml(adminUrl)}" style="color:#0b5cad">Landing Pages tab</a>. Counts are taken nightly.</p>`
    : '';

  return {
    subject,
    html: `<p style="${P}">${intro}</p>${tables.join('')}${more}${footer}`,
  };
}

type Settings = NonNullable<
  NonNullable<ResourceDirectory['landingPages']>['coverageEmail']
>;

/** The tenant's live pages under the minimum, sorted by topic and place. */
async function uncoveredPages(
  payload: Payload,
  tenantId: string,
  locale: string,
  minimum: number,
  origin: string | null,
): Promise<{ total: number; pages: UncoveredPage[] }> {
  const { rows } = await landingDb(payload).execute(sql`
    SELECT
      p.id,
      p.region_type,
      p.region_name,
      p.region_state,
      p.result_count,
      p.visibility,
      (
        SELECT
          name
        FROM
          lp_topics_locales l
        WHERE
          l._parent_id = p.topic_id
          AND l._locale = ${locale}
      ) AS topic,
      (
        SELECT
          path
        FROM
          lp_slugs s
        WHERE
          s.page_id = p.id
          AND s.locale = ${locale}
          AND s.current
        LIMIT
          1
      ) AS path,
      t.region_type AS target_type,
      t.region_name AS target_name,
      t.region_state AS target_state
    FROM
      lp_pages p
      LEFT JOIN lp_pages t ON t.id = p.coverage_target_id
    WHERE
      p.tenant_id = ${tenantId}
      AND p.status = 'live'
      AND p.result_count IS NOT NULL
  `);
  const label = (type: unknown, name: unknown, state: unknown) =>
    regionLabel({
      type: type as 'state' | 'county' | 'place',
      name: String(name),
      state: String(state),
    });
  const pages = rows
    .filter((row) => Number(row.result_count) < minimum)
    .map((row) => ({
      topic: String(row.topic ?? 'Untitled topic'),
      place: label(row.region_type, row.region_name, row.region_state),
      count: Number(row.result_count),
      url:
        origin && row.path
          ? `${origin}${localizedLandingHref(String(row.path), locale, locale)}`
          : null,
      redirectsTo:
        row.visibility === 'redirect' && row.target_name
          ? label(row.target_type, row.target_name, row.target_state)
          : null,
    }))
    .sort(
      (a, b) =>
        a.topic.localeCompare(b.topic) || a.place.localeCompare(b.place),
    );
  return { total: rows.length, pages };
}

/** Sends one directory's email now; returns how many pages it listed. */
export async function sendCoverageEmail(
  payload: Payload,
  directory: ResourceDirectory,
  settings: Settings,
): Promise<number> {
  const tenantId =
    typeof directory.tenant === 'string'
      ? directory.tenant
      : directory.tenant?.id;
  if (!tenantId) throw new Error('Resource Directory has no tenant');
  const tenant = await payload.findByID({
    collection: 'tenants',
    id: tenantId,
    depth: 0,
  });
  const host = tenantCanonicalHost(tenant);
  const origin = host
    ? withOptionalCustomBasePath(`https://${host}`).replace(/\/$/, '')
    : null;
  const locale = tenant.defaultLocale ?? 'en';
  const minimum = settings.minResults ?? 1;
  const { total, pages } = await uncoveredPages(
    payload,
    tenantId,
    locale,
    minimum,
    origin,
  );
  const brandName = directory.name ?? tenant.name ?? 'Your directory';
  const { subject, html } = coverageEmail({
    brandName,
    minimum,
    total,
    pages,
    adminUrl: origin
      ? `${origin}/admin/collections/resource-directories/${directory.id}`
      : null,
  });
  const address = payload.email?.defaultFromAddress;
  await payload.sendEmail({
    from: address ? `"Connect 211" <${address}>` : undefined,
    to: (settings.recipients ?? []).map((r) => r.email),
    subject,
    html,
    // Only with a CSV: an `attachments` key without a list breaks the
    // SendGrid transport.
    ...(pages.length > COVERAGE_EMAIL_ROWS && {
      attachments: [
        {
          filename: `landing-page-coverage-${new Date().toISOString().slice(0, 10)}.csv`,
          content: coverageCsv(pages),
          contentType: 'text/csv',
        },
      ],
    }),
  });
  return pages.length;
}

export type CoverageEmailSummary = {
  ran: boolean;
  due: number;
  sent: number;
  failed: number;
};

/**
 * Sends the emails due on New York's current date, once per date
 * (`lastSentAt`). Does work only in the 04:00 hour, unless `force`.
 */
export async function runCoverageEmails(
  payload: Payload,
  { force = false, now = new Date() } = {},
): Promise<CoverageEmailSummary> {
  const clock = getDeliveryClock(now);
  const summary = { ran: false, due: 0, sent: 0, failed: 0 };
  if (!force && clock.hour !== COVERAGE_EMAIL_HOUR) return summary;
  summary.ran = true;

  const { docs } = await payload.find({
    collection: 'resource-directories',
    where: { 'featureFlags.enableLandingPages': { equals: true } },
    depth: 0,
    pagination: false,
    locale: 'en',
  });
  for (const directory of docs) {
    const settings = directory.landingPages?.coverageEmail;
    if (!settings?.recipients?.length) continue;
    if (!isCoverageEmailDue(settings.frequency ?? 'weekly', clock.date)) {
      continue;
    }
    const last = settings.lastSentAt
      ? getDeliveryClock(new Date(settings.lastSentAt)).date
      : null;
    if (last === clock.date) continue;
    summary.due++;
    try {
      const listed = await sendCoverageEmail(payload, directory, settings);
      // Straight to the table: a Payload update would run the directory's
      // hooks (cache pushes, translation) for a bookkeeping field.
      await landingDb(payload).execute(sql`
        UPDATE rds
        SET
          landing_pages_coverage_email_last_sent_at = now()
        WHERE
          id = ${directory.id}
      `);
      summary.sent++;
      log.info(
        { event: 'landing_coverage_email', directoryId: directory.id, listed },
        'Landing page coverage email sent',
      );
    } catch (err) {
      summary.failed++;
      log.error(
        { err, directoryId: directory.id },
        'Landing page coverage email failed',
      );
    }
  }
  return summary;
}

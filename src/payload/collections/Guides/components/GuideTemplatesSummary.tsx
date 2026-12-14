'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { useTenantId } from '../../LandingPages/components/useTenantId';

import '../../LandingPages/components/LandingTopicsField.css';

type TemplateRow = {
  id: number;
  name: string;
  status: 'draft' | 'published';
  showOnHome?: boolean | null;
  sections?: unknown[] | null;
};

/**
 * The top of the Guides tab: this tenant's guide templates in page order,
 * with links to edit them or add one (docs/guides.md, CMS).
 */
const GuideTemplatesSummary = () => {
  const tenantId = useTenantId();
  const [templates, setTemplates] = useState<TemplateRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    let cancelled = false;
    fetch(
      `/api/guide-templates?where[tenant][equals]=${encodeURIComponent(tenantId)}&limit=0&depth=0&locale=en&sort=_order&select[name]=true&select[status]=true&select[showOnHome]=true&select[sections]=true`,
      { credentials: 'include' },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = (await response.json()) as { docs: TemplateRow[] };
        if (!cancelled) setTemplates(body.docs);
      })
      .catch((err: Error) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [tenantId]);

  return (
    <section className="landing-topics">
      <header className="landing-topics__header">
        <div>
          <h3 className="landing-topics__title">Guide templates</h3>
          <p className="landing-topics__muted">
            Guides visitors print for their area, in the order they appear on
            the Guides page. Drag rows in the list to reorder.
          </p>
        </div>
      </header>
      {error && <p className="landing-topics__error">{error}</p>}
      {templates === null ? (
        !error && <p className="landing-topics__muted">Loading guides…</p>
      ) : templates.length === 0 ? (
        <p className="landing-topics__muted">No guide templates yet.</p>
      ) : (
        <table className="landing-topics__table">
          <thead>
            <tr>
              <th>Guide</th>
              <th>Status</th>
              <th>Sections</th>
            </tr>
          </thead>
          <tbody>
            {templates.map((template) => (
              <tr key={template.id}>
                <td>
                  <Link
                    href={`/admin/collections/guide-templates/${template.id}`}
                  >
                    {template.name}
                  </Link>
                  {template.showOnHome && (
                    <span className="landing-topics__muted"> · home page</span>
                  )}
                </td>
                <td>
                  {template.status === 'published' ? 'Published' : 'Draft'}
                </td>
                <td>{template.sections?.length ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p>
        <Link href="/admin/collections/guide-templates/create">
          New guide template
        </Link>
        {' · '}
        <Link href="/admin/collections/guide-templates">
          All guide templates
        </Link>
      </p>
    </section>
  );
};

export default GuideTemplatesSummary;

import type { DefaultServerCellComponentProps } from 'payload';

import { pageAddresses } from '@/payload/services/landingPagesAdmin';
import { relationId } from '@/payload/utilities/relationId';

/** Page list column: the page's current URL in the default locale. */
export default async function LandingPageAddressesCell({
  rowData,
  payload,
}: DefaultServerCellComponentProps) {
  const tenantId = relationId(rowData?.tenant);
  if (!rowData?.id || !tenantId) return null;
  const current = (
    await pageAddresses(payload, tenantId, rowData.id as number)
  ).filter((a) => a.current);
  const first = current[0];
  if (!first) return <span>—</span>;
  return (
    <span>
      <a href={first.href} target="_blank" rel="noreferrer">
        /{first.path}
      </a>
      {current.length > 1 && (
        <span title={current.map((a) => a.locale).join(', ')}>
          {' '}
          · {current.length} languages
        </span>
      )}
    </span>
  );
}

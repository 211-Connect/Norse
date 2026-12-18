'use client';

import { useRowLabel } from '@payloadcms/ui';

/** "1. Rent help" instead of "Section 01". */
export const GuideSectionRowLabel = () => {
  const { data, rowNumber } = useRowLabel<{ heading?: string | null }>();
  return (
    <span>
      {(rowNumber ?? 0) + 1}. {data?.heading?.trim() || 'New section'}
    </span>
  );
};

/** "Rent Assistance · codes BH-3800.7000". */
export const GuideSourceRowLabel = () => {
  const { data } = useRowLabel<{
    label?: string | null;
    queryType?: string | null;
    query?: string | null;
  }>();
  const search = data?.query?.trim();
  return (
    <span>
      {data?.label?.trim() || 'New source'}
      {search && (
        <span style={{ opacity: 0.6 }}>
          {' · '}
          {data?.queryType === 'taxonomy' ? 'codes' : 'text'} {search}
        </span>
      )}
    </span>
  );
};

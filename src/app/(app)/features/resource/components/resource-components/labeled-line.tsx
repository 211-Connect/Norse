import { Fragment } from 'react';

import { cn } from '@/app/(app)/shared/lib/utils';

export function LabeledLine({
  label,
  items,
  truncated = false,
  testId,
}: {
  label: string;
  items: readonly { key: string; name: string; highlight?: boolean }[];
  truncated?: boolean;
  testId: string;
}) {
  return (
    <p className="mt-1 text-sm" data-testid={testId}>
      <span className="font-semibold">{label}</span>{' '}
      {items.map((item, i) => (
        <Fragment key={item.key}>
          {i > 0 && ', '}
          <span
            className={cn(item.highlight && 'font-semibold text-green-800')}
            data-highlight={item.highlight || undefined}
          >
            {item.name}
          </span>
        </Fragment>
      ))}
      {truncated && '…'}
    </p>
  );
}

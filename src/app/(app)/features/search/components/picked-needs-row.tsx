'use client';

import { X } from 'lucide-react';

import {
  useNeedLabels,
  useV2Navigate,
  useV2Search,
  useV2Url,
} from '../v2/use-v2-search';
import { pickedNeedChips, withoutNeed } from '../v2/v2-contract';

export function PickedNeedsRow() {
  const { needs } = useV2Url();
  const { data } = useV2Search();
  const labels = useNeedLabels(data);
  const { write } = useV2Navigate();
  const chips = pickedNeedChips(needs, labels);
  if (chips.length === 0) return null;
  return (
    <div
      data-testid="picked-needs"
      className="flex flex-wrap items-center gap-2"
    >
      <span className="text-muted-foreground text-sm">You picked:</span>
      {chips.map(({ code, label }) => (
        <span
          key={code}
          className="border-primary bg-primary/10 inline-flex items-center gap-1 rounded-full border py-1 pr-1 pl-3 text-sm"
        >
          {label}
          <button
            type="button"
            aria-label={`Remove ${label}`}
            data-testid="picked-need-remove"
            className="hover:bg-primary/20 flex size-6 items-center justify-center rounded-full"
            onClick={() => write(withoutNeed(needs, code))}
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </span>
      ))}
    </div>
  );
}

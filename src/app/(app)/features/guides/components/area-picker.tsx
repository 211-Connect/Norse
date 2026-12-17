'use client';

import { Command } from 'cmdk';
import { Check, ChevronDown, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { GuideArea } from '@/app/(app)/features/guides/lib/types';
import { cn } from '@/app/(app)/shared/lib/utils';

/** Lower case without accents, so "Wenatchee" matches "wenat" and "é" "e". */
export const foldText = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const GROUPS = [
  { type: 'state', label: 'dialog.area_states' },
  { type: 'county', label: 'dialog.area_counties' },
  { type: 'place', label: 'dialog.area_cities' },
] as const;

/**
 * Areas whose name contains the query, names starting with it first; all
 * of them, in their order, for an empty query.
 */
export function matchAreas(areas: GuideArea[], query: string): GuideArea[] {
  const needle = foldText(query);
  if (!needle) return areas;
  const starts: GuideArea[] = [];
  const contains: GuideArea[] = [];
  for (const area of areas) {
    const name = foldText(area.name);
    if (name.startsWith(needle)) starts.push(area);
    else if (name.includes(needle)) contains.push(area);
  }
  return [...starts, ...contains];
}

type AreaPickerProps = {
  id: string;
  areas: GuideArea[];
  value: string | undefined;
  onChange: (areaId: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * The guide dialog's area choice: a button showing the area; opened, a
 * search field over the areas, grouped by kind (states, counties, cities)
 * and filtered in the browser as the visitor types. Inline rather than a
 * popover, so it scrolls with the dialog. Escape closes it (the dialog
 * keeps itself open meanwhile, see `GuideDialog`).
 */
export function AreaPicker({
  id,
  areas,
  value,
  onChange,
  open,
  onOpenChange,
}: AreaPickerProps) {
  const { t } = useTranslation('guides');
  const [query, setQuery] = useState('');
  const selected = areas.find((area) => area.id === value);

  const matches = useMemo(() => matchAreas(areas, query), [areas, query]);
  // While searching, the best matches lead whatever their kind.
  const groups = query.trim()
    ? [{ type: 'match', label: null, areas: matches }]
    : GROUPS.map(({ type, label }) => ({
        type,
        label,
        areas: matches.filter((area) => area.type === type),
      })).filter((group) => group.areas.length > 0);
  const showGroupHeadings = groups.length > 1;

  const close = () => {
    setQuery('');
    onOpenChange(false);
  };

  if (!open) {
    return (
      <button
        type="button"
        id={id}
        className="border-control-border focus-visible:ring-ring flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border bg-transparent px-3 py-[5px] text-left text-sm shadow-sm focus-visible:ring-2 focus-visible:outline-none"
        aria-haspopup="listbox"
        aria-expanded={false}
        onClick={() => onOpenChange(true)}
        data-testid="guide-area"
        data-area={value ?? ''}
      >
        <span className={cn('truncate', !selected && 'text-muted-foreground')}>
          {selected?.name ?? t('dialog.area_placeholder')}
        </span>
        <ChevronDown
          className="size-4 shrink-0 opacity-50"
          aria-hidden="true"
        />
      </button>
    );
  }

  return (
    <Command
      shouldFilter={false}
      label={t('dialog.area')}
      className="rounded-md border shadow-sm"
      data-testid="guide-area-picker"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          close();
        }
      }}
    >
      <div className="flex items-center gap-2 border-b px-3">
        <Search
          className="text-muted-foreground size-4 shrink-0"
          aria-hidden="true"
        />
        <Command.Input
          id={id}
          autoFocus
          value={query}
          onValueChange={setQuery}
          placeholder={t('dialog.area_search')}
          className="h-9 w-full bg-transparent text-sm outline-none"
          data-testid="guide-area-search"
        />
      </div>
      <Command.List className="max-h-64 overflow-y-auto p-1">
        <Command.Empty className="text-muted-foreground px-2 py-3 text-sm">
          {t('dialog.area_no_match', { query })}
        </Command.Empty>
        {groups.map((group) => (
          <Command.Group
            key={group.type}
            heading={
              showGroupHeadings && group.label ? t(group.label) : undefined
            }
            className="[&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold"
          >
            {group.areas.map((area) => (
              <Command.Item
                key={area.id}
                value={area.id}
                onSelect={() => {
                  onChange(area.id);
                  close();
                }}
                className="data-[selected=true]:bg-accent flex cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-sm"
              >
                {area.name}
                {area.id === value && (
                  <Check className="size-4 shrink-0" aria-hidden="true" />
                )}
              </Command.Item>
            ))}
          </Command.Group>
        ))}
      </Command.List>
    </Command>
  );
}

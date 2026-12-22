'use client';

import { LanguagesIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { getLanguageName } from '../lib/language-names';
import { cn } from '../lib/utils';
import { Label } from './ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';

type LanguageSwitcherPrimitiveProps = {
  value: string;
  onValueChange: (locale: string) => void;
  locales: string[];
  triggerId: string;
  contentId: string;
  align?: 'start' | 'end';
  triggerClassName?: string;
  showIcon?: boolean;
  /** Accessible name; defaults to the header's "change the site language". */
  label?: string;
};

/**
 * Presentational locale `Select` — no routing/navigation side effects.
 * Used by the header's `LanguageSwitcher` (which adds routing + tracking)
 * and by the print dialog's directory-language picker.
 */
export const LanguageSwitcherPrimitive = ({
  value,
  onValueChange,
  locales,
  triggerId,
  contentId,
  align = 'end',
  triggerClassName,
  showIcon = true,
  label,
}: LanguageSwitcherPrimitiveProps) => {
  const { t } = useTranslation('common');
  const accessibleLabel = label ?? t('header.language_select_label');

  return (
    <Select
      a11yLabel={
        <Label htmlFor={triggerId} className="sr-only">
          {accessibleLabel}
        </Label>
      }
      contentId={contentId}
      value={value}
      onValueChange={onValueChange}
    >
      <SelectTrigger
        id={triggerId}
        className={cn(
          'border-input h-8 w-auto min-w-36 text-xs font-medium',
          triggerClassName,
        )}
      >
        <div className="flex items-center gap-1 overflow-hidden">
          {showIcon && <LanguagesIcon className="size-4" aria-hidden="true" />}
          <SelectValue placeholder={accessibleLabel}>
            <span className="leading-5 capitalize">
              {getLanguageName(value)}
            </span>
          </SelectValue>
        </div>
      </SelectTrigger>
      <SelectContent align={align}>
        {locales.map((locale: string) => {
          const languageName = getLanguageName(locale);

          return (
            <SelectItem key={locale} value={locale}>
              <span className="capitalize">{languageName}</span>
              {` (${locale})`}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
};

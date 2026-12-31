'use client';

import { useTranslation } from 'react-i18next';
import { ToggleGroup, ToggleGroupItem } from '@radix-ui/react-toggle-group';
import { deleteCookie, setCookie } from 'cookies-next';
import { useAtomValue, useSetAtom } from 'jotai';
import { useEffect } from 'react';

import { useAppConfig } from '../../hooks/use-app-config';
import { USER_PREF_FONT_SIZE } from '../../lib/constants';
import { cn } from '../../lib/utils';
import { accessibilityAtom } from '../../store/accessibility';

export const FontSizeToggle = ({ className }: { className?: string }) => {
  const { t } = useTranslation('common');
  const accessibility = useAtomValue(accessibilityAtom);
  const setAccessibility = useSetAtom(accessibilityAtom);

  const appConfig = useAppConfig();
  const enabled = appConfig.accessibility.fontSize.allowedValues.length > 1;

  useEffect(() => {
    if (
      enabled &&
      appConfig.accessibility.fontSize.allowedValues.includes(
        accessibility.fontSize,
      )
    ) {
      document.documentElement.style.fontSize = accessibility.fontSize;
      setCookie(USER_PREF_FONT_SIZE, accessibility.fontSize);
    } else {
      deleteCookie(USER_PREF_FONT_SIZE);
    }
  }, [
    accessibility.fontSize,
    appConfig.accessibility.fontSize.allowedValues,
    enabled,
  ]);

  if (!enabled) {
    return null;
  }

  const toggleItemClass =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

  return (
    <ToggleGroup
      type="single"
      aria-label={t('ui.font_size', 'Font size toggle')}
      className={cn(
        'text-foreground [&>*[data-state=on]]:bg-background-highlight flex flex-shrink-0 gap-1 rounded bg-white p-0.5 font-medium [&>*]:cursor-pointer [&>*]:rounded [&>*]:p-[7px]',
        className,
      )}
      value={accessibility.fontSize}
      onValueChange={(value) => {
        if (value) setAccessibility({ fontSize: value });
      }}
    >
      <ToggleGroupItem
        className={cn('text-xs', toggleItemClass)}
        value={appConfig.accessibility.fontSize.allowedValues[0]}
        aria-label={t('ui.font_normal', 'Normal font size')}
      >
        A
      </ToggleGroupItem>
      <ToggleGroupItem
        className={cn('text-lg leading-4', toggleItemClass)}
        value={appConfig.accessibility.fontSize.allowedValues[1]}
        aria-label={t('ui.font_larger', 'Larger font size')}
      >
        A
      </ToggleGroupItem>
    </ToggleGroup>
  );
};

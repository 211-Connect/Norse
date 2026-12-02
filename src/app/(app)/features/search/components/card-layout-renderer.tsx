'use client';

import type { ReactNode } from 'react';

import { Card, CardContent } from '@/app/(app)/shared/components/ui/card';
import { Separator } from '@/app/(app)/shared/components/ui/separator';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { ResultType } from '@/app/(app)/shared/store/results';
import { cleanSeparators } from '@/app/(app)/shared/utils/layout-utils';

import { SearchCardComponentId } from '../types/card-component-ids';
import { SearchCardLayoutConfig } from '../types/card-layout-config';
import type { MatchedNeed } from './search-card-components/types';
import {
  getSearchCardComponentById,
  shouldSearchCardComponentRender,
} from './card-component-registry';

interface CardLayoutRendererProps {
  layout: SearchCardLayoutConfig;
  result: ResultType;
  footer?: ReactNode;
  matchedNeeds?: MatchedNeed[];
}

export function CardLayoutRenderer({
  layout,
  result,
  footer,
  matchedNeeds,
}: CardLayoutRendererProps) {
  const appConfig = useAppConfig();

  if (!layout || layout.length === 0) {
    return null;
  }

  const itemsToRender = layout.filter((item) =>
    shouldSearchCardComponentRender(
      item.componentId,
      result,
      appConfig,
      matchedNeeds,
    ),
  );

  const allRenderedComponents = itemsToRender.map((item, itemIndex) => {
    const Component = getSearchCardComponentById(item.componentId);
    if (!Component) {
      console.warn(`Component not found for ID: ${item.componentId}`);
      return null;
    }

    const isSeparator = item.componentId === SearchCardComponentId.SEPARATOR;
    return {
      element: (
        <div
          key={
            isSeparator
              ? `separator-${itemIndex}`
              : `item-${item.componentId}-${itemIndex}`
          }
          data-component-id={item.componentId}
        >
          <Component
            result={result}
            customAttribute={item.customAttribute}
            matchedNeeds={matchedNeeds}
          />
        </div>
      ),
      isSeparator,
    };
  });

  const withoutNulls = allRenderedComponents.filter(
    (item): item is NonNullable<typeof item> => item !== null,
  );

  const cleanedComponents = cleanSeparators(withoutNulls);

  const renderedComponents = cleanedComponents.map((item) => item.element);

  if (renderedComponents.length === 0) {
    return null;
  }

  return (
    <>
      <Card
        id={result._id}
        // The map scrolls a result here below a sticky header (see scrollToResult).
        className="flex scroll-mt-[var(--result-scroll-margin,0px)] flex-col overflow-hidden transition-[box-shadow,border-color] duration-200 ease-out hover:border-primary/30 hover:shadow-md sm:p-4 print:border-none print:shadow-none"
      >
        <CardContent className="flex min-w-0 flex-col gap-2">
          {renderedComponents}
          {footer}
        </CardContent>
      </Card>

      <Separator className="hidden border-b border-black bg-none print:block" />
    </>
  );
}

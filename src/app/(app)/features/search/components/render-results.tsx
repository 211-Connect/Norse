'use client';

import { useSearchResults } from '../context/search-results-context';
import { SearchCardLayoutConfig } from '../types/card-layout-config';
import { CardLayoutRenderer } from './card-layout-renderer';
import { NoResultsCard } from './no-results-card';
import { WidenAreaLink } from './widen-area-link';

type RenderResultsProps = {
  cardLayout: SearchCardLayoutConfig;
};

export function RenderResults({ cardLayout }: RenderResultsProps) {
  const { results } = useSearchResults();

  return (
    <>
      {results.length === 0 && <NoResultsCard />}
      {results.map((result) => (
        <CardLayoutRenderer
          key={result._id}
          result={result}
          layout={cardLayout}
        />
      ))}
      {/* With no results it is in the card instead. */}
      {results.length > 0 && <WidenAreaLink />}
    </>
  );
}

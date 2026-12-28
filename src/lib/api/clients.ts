import { API_URL } from '@/app/(app)/shared/lib/constants';
import { instrumentedApiFetch } from '@/lib/telemetry/api-fetch';

import { Analytics } from './generated/Analytics';
import { CrawlerTrafficInternal } from './generated/CrawlerTrafficInternal';
import { FavoriteList } from './generated/FavoriteList';
import { Favorite } from './generated/Favorite';
import { Geocoding } from './generated/Geocoding';
import { PrintableDirectories } from './generated/PrintableDirectories';
import { PrintableDirectoriesPublic } from './generated/PrintableDirectoriesPublic';
import { PrintableGuidesPublic } from './generated/PrintableGuidesPublic';
import { PrintableDirectoryDeliveries } from './generated/PrintableDirectoryDeliveries';
import { PrintableDirectoryDeliveriesInternal } from './generated/PrintableDirectoryDeliveriesInternal';
import { Region } from './generated/Region';
import { Resource } from './generated/Resource';
import { ResourceIdsInternal } from './generated/ResourceIdsInternal';
import { Search } from './generated/Search';
import { ShortUrl } from './generated/ShortUrl';
import { Suggestion } from './generated/Suggestion';
import { Taxonomy } from './generated/Taxonomy';
import { TaxonomyScorecard } from './generated/TaxonomyScorecard';

const baseArgs = {
  baseUrl: API_URL || '',
  baseApiParams: {
    headers: {
      'x-api-version': '1',
    },
  },
};

/** Generated clients share the base config but get their own instrumented fetch. */
const clientArgs = (clientName: string) => ({
  ...baseArgs,
  customFetch: instrumentedApiFetch(clientName),
});

export const analyticsApiClient = new Analytics(clientArgs('analytics'));

export const crawlerTrafficInternalApiClient = new CrawlerTrafficInternal(
  clientArgs('crawler-traffic-internal'),
);

export const searchApiClient = new Search(clientArgs('search'));

export const shortUrlApiClient = new ShortUrl(clientArgs('short-url'));

export const geocodingApiClient = new Geocoding(clientArgs('geocoding'));

export const printableDirectoriesApiClient = new PrintableDirectories(
  clientArgs('printable-directories'),
);

export const printableDirectoriesPublicApiClient =
  new PrintableDirectoriesPublic(clientArgs('printable-directories-public'));

/** Printable guides (docs/guides.md): resolves a guide template for an area. */
export const printableGuidesPublicApiClient = new PrintableGuidesPublic(
  clientArgs('printable-guides-public'),
);

export const printableDirectoryDeliveriesApiClient =
  new PrintableDirectoryDeliveries(
    clientArgs('printable-directory-deliveries'),
  );

export const printableDirectoryDeliveriesInternalApiClient =
  new PrintableDirectoryDeliveriesInternal(
    clientArgs('printable-directory-deliveries-internal'),
  );

export const taxonomyScorecardApiClient = new TaxonomyScorecard(
  clientArgs('taxonomy-scorecard'),
);

export const favoriteListApiClient = new FavoriteList(
  clientArgs('favorite-list'),
);

export const favoriteApiClient = new Favorite(clientArgs('favorite'));

export const regionApiClient = new Region(clientArgs('region'));

export const resourceApiClient = new Resource(clientArgs('resource'));

export const resourceIdsInternalApiClient = new ResourceIdsInternal(
  clientArgs('resource-ids-internal'),
);

export const suggestionApiClient = new Suggestion(clientArgs('suggestion'));

export const taxonomyApiClient = new Taxonomy(clientArgs('taxonomy'));

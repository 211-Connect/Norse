/** How a browser spec reads the flat `/api/v2-search` answer. */

export type ListAnswer = {
  total_items: number;
  results: { id: string; lat?: number | null; lng?: number | null }[];
};

export const listedIds = (answer: ListAnswer) =>
  answer.results.map((result) => result.id);

export const locatedIds = (answer: ListAnswer) =>
  answer.results
    .filter((result) => result.lat != null && result.lng != null)
    .map((result) => result.id);

/** Keeps the first `shown` results and claims `total` of them. */
export function cutList(answer: ListAnswer, shown: number, total: number) {
  answer.results = answer.results.slice(0, shown);
  answer.total_items = total;
}

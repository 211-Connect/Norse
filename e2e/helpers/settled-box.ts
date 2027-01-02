import { expect, type Locator } from '@playwright/test';

export async function settledBox(locator: Locator) {
  let previous = '';
  await expect
    .poll(
      async () => {
        const current = JSON.stringify(await locator.boundingBox());
        const stable = current === previous;
        previous = current;
        return stable;
      },
      { intervals: [250] },
    )
    .toBe(true);
  return (await locator.boundingBox())!;
}

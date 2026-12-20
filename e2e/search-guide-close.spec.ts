import { expect, isV2SearchEnabled, LOCALE, siteUrl, test } from './helpers';

const VIEWPORTS = [
  { name: 'desktop 1280', width: 1280, height: 800 },
  { name: 'phone 390', width: 390, height: 844 },
];

test.describe('Search guide close button', () => {
  test.skip(() => !isV2SearchEnabled(), 'v2 search is off on this site');

  for (const viewport of VIEWPORTS) {
    test(`receives the mouse click and closes the guide at ${viewport.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.goto(siteUrl(`${LOCALE}/find`));
      await page.getByTestId('landing-input').click();

      const close = page.getByTestId('guide-close');
      await expect(close).toBeVisible();

      const box = await close.boundingBox();
      if (!box) throw new Error('guide-close has no bounding box');
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;

      const hitTestId = await page.evaluate(
        ({ px, py }) =>
          document
            .elementFromPoint(px, py)
            ?.closest('[data-testid]')
            ?.getAttribute('data-testid') ?? null,
        { px: x, py: y },
      );
      expect(hitTestId).toBe('guide-close');

      await page.mouse.click(x, y);
      await expect(close).toBeHidden();
    });
  }

  test('a click outside the guide closes it at desktop 1280', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(siteUrl(`${LOCALE}/find`));
    await page.getByTestId('landing-input').click();
    const close = page.getByTestId('guide-close');
    await expect(close).toBeVisible();
    await page.mouse.click(10, 500);
    await expect(close).toBeHidden();
  });
});

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  ANALYTICS_DEFAULT_LAYOUT,
  WIDGET_INFO,
  WidgetSlug,
} from '../src/payload/components/analytics/widgetInfo';

describe('Blocked Bots widget (ISS-2366)', () => {
  test('Blocked Bots is not in the default layout; Crawler traffic is, full width last', () => {
    const slugs = ANALYTICS_DEFAULT_LAYOUT.map((w) => w.widgetSlug);
    assert.ok(slugs.includes(WidgetSlug.PageViews));
    assert.ok(!slugs.includes(WidgetSlug.BlockedBots));
    assert.deepEqual(ANALYTICS_DEFAULT_LAYOUT.at(-1), {
      widgetSlug: WidgetSlug.CrawlerTraffic,
      width: 'full',
    });
    assert.equal(WidgetSlug.BlockedBots, 'analytics-blocked-bots');
  });

  test('descriptions: Page Views points at Blocked Bots and both say what is excluded', () => {
    assert.match(WIDGET_INFO[WidgetSlug.PageViews], /Blocked Bots/);
    assert.match(
      WIDGET_INFO[WidgetSlug.BlockedBots],
      /not included in Page Views/,
    );
    assert.match(WIDGET_INFO[WidgetSlug.BlockedBots], /not blocked/i);
  });
});

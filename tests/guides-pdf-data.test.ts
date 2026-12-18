import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  type GuidePdfTranslate,
  guideFileName,
  guideToPdfData,
} from '../src/app/(app)/features/guides/lib/guide-pdf-data';
import type { MadeGuide } from '../src/app/(app)/shared/serverActions/guides/makeGuide';

const resource = (id: string) =>
  ({
    id,
    resource: { _id: id, name: `Place ${id}`, addresses: [], translation: {} },
  }) as unknown as MadeGuide['sections'][number]['resources'][number];

const t = ((key: string, options?: { count: number }) =>
  options ? `${key}:${options.count}` : key) as GuidePdfTranslate;

const guide: MadeGuide = {
  name: 'Comida y Ayuda',
  description: 'Food near you',
  area: {
    id: 'county:53053',
    type: 'county',
    name: 'Pierce County, WA',
    state: 'WA',
  },
  generatedAt: '2026-12-14T00:00:00.000Z',
  sections: [
    {
      id: 'a',
      heading: 'Food banks',
      description: 'Free groceries',
      maxResources: 10,
      resources: [resource('1'), resource('2')],
    },
    {
      id: 'b',
      heading: 'Meals',
      description: '',
      maxResources: 10,
      resources: [],
    },
  ],
};

test('the cover and header name the guide and the area', () => {
  const data = guideToPdfData(guide, t);
  assert.equal(data.cover.title, 'Comida y Ayuda');
  assert.equal(data.cover.description, 'Pierce County, WA');
  assert.deepEqual(data.header.layout, ['logo', 'text', 'endText']);
  assert.equal(data.header.text, 'Comida y Ayuda');
  assert.equal(data.header.endText, 'Pierce County, WA');
  assert.equal(data.cover.coverImageUrlFront, undefined);
});

test('the cover lists the sections with places and their counts', () => {
  const data = guideToPdfData(guide, t);
  assert.equal(data.cover.intro, 'Food near you');
  assert.deepEqual(data.cover.contents, {
    label: 'pdf.contents',
    items: [{ heading: 'Food banks', detail: 'pdf.places:2' }],
  });
  assert.equal(data.cover.note, 'pdf.note');
});

test('sections with no places are left out', () => {
  const data = guideToPdfData(guide, t);
  assert.deepEqual(
    data.sections.map((section) => [section.id, section.items.length]),
    [['a', 2]],
  );
});

test('the file name is the guide and area, ASCII only', () => {
  assert.equal(guideFileName(guide), 'comida-y-ayuda-pierce-county-wa.pdf');
  assert.equal(
    guideFileName({
      ...guide,
      name: 'Ăn uống',
      area: { ...guide.area, name: '' },
    }),
    'an-uong.pdf',
  );
  assert.equal(
    guideFileName({
      ...guide,
      name: '食物',
      area: { ...guide.area, name: '' },
    }),
    'guide.pdf',
  );
});

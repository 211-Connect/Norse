import assert from 'node:assert/strict';
import test from 'node:test';

import {
  formatPhoneNumber,
  getPhoneHref,
} from '../src/app/(app)/shared/utils/phone';

const links: [string, string][] = [
  ['800-5HU-NGRY', 'tel:+18005486479'],
  ['855-ILA-FLAN', 'tel:+18554523526'],
  ['1-800-Flowers ext. 12', 'tel:+18003569377,12'],
  ['(800) 4-A-CHILD', 'tel:+18004224453'],
  ['800-273-TALK (8255)', 'tel:+18002738255'],
  ['1-888-7-HELPLINE', 'tel:+18887435754'],
  ['877-SAMHSA-7', 'tel:+18777264727'],
  ['630-961-2992 x1128', 'tel:+16309612992,1128'],
  ['(206) 644-3400;ext=x2 then x9', 'tel:+12066443400,2'],
  ['(206) 568-7845;ext=Ext. 5', 'tel:+12065687845,5'],
  ['607-936-3704;ext=ext 1053', 'tel:+16079363704,1053'],
  ['(206) 717-7460;ext=460 or 481', 'tel:+12067177460,460'],
  ['(206) 501-4357;ext=197/200', 'tel:+12065014357,197'],
  ['(253) 474-0400;ext=Option 2', 'tel:+12534740400'],
  ['(425) 873-9700;ext=800-346-9257', 'tel:+14258739700'],
  ['(206) 322-7700;ext=2064869755', 'tel:+12063227700'],
  ['315-343-2344 Then Press #6', 'tel:+13153432344'],
  ['315-656-3491 if  no answer call315-243-8435', 'tel:+13156563491'],
  ['315-783-7527 or 315-489-3081', 'tel:+13157837527'],
  ['Call 2-1-1 or 1-800-901-2180', 'tel:+18009012180'],
  ['Text HOME to 741741', 'tel:741741'],
  ['315-555 ask for Bob', 'tel:315555'],
  ['988', 'tel:988'],
  ['211', 'tel:211'],
  ['garbage', 'tel:'],
];

test('a call link holds digits only, whatever the provider wrote', () => {
  for (const [written, link] of links) {
    assert.equal(getPhoneHref(written), link, written);
  }
});

test('the text on screen stays as the provider wrote it', () => {
  assert.equal(formatPhoneNumber('800-5HU-NGRY'), '800-5HU-NGRY');
});

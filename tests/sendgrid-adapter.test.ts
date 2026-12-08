import sgMail from '@sendgrid/mail';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { sendGridTransport } from '../src/payload/utilities/sendgridAdapter';

/** Sends `source` through the transport; resolves with SendGrid's message. */
function send(source: Record<string, unknown>) {
  const transport = sendGridTransport({ apiKey: 'SG.test' });
  let sent: Record<string, unknown> | null = null;
  const original = sgMail.send;
  (sgMail as unknown as { send: unknown }).send = (
    msg: Record<string, unknown>,
    _multiple: unknown,
    callback: (err: Error | null) => void,
  ) => {
    sent = msg;
    callback(null);
  };
  return new Promise<Record<string, unknown> | null>((resolve, reject) => {
    transport.send(
      { normalize: (cb: (err: null, s: unknown) => void) => cb(null, source) },
      (err) => {
        (sgMail as unknown as { send: unknown }).send = original;
        if (err) reject(err);
        else resolve(sent);
      },
    );
  });
}

const base = {
  from: { name: 'Connect 211', address: 'support@connect211.com' },
  to: [{ name: '', address: 'someone@example.com' }],
  subject: 'Coverage',
  html: '<p>Hi</p>',
};

describe('sendGridTransport', () => {
  test('sends a message whose attachments key is undefined', async () => {
    const msg = await send({ ...base, attachments: undefined });
    assert.equal(msg?.subject, 'Coverage');
    assert.deepEqual(msg?.attachments, []);
  });

  test('maps attachments', async () => {
    const msg = await send({
      ...base,
      attachments: [
        { filename: 'a.csv', content: 'x,y', contentType: 'text/csv' },
      ],
    });
    assert.deepEqual(msg?.attachments, [
      {
        content: 'x,y',
        filename: 'a.csv',
        type: 'text/csv',
        disposition: 'attachment',
      },
    ]);
  });

  test('a message it cannot read fails the send instead of throwing', async () => {
    await assert.rejects(send({ ...base, alternatives: [null] }));
  });
});

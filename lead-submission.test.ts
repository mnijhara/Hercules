import { test } from 'node:test';
import assert from 'node:assert/strict';
import { submitLead } from './src/leadSubmission.ts';

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('submitLead returns delivery and duplicate flag', async () => {
  const result = await submitLead({ name: 'A' }, 'fallback', 1000, async () =>
    jsonResponse(202, { ok: true, delivery: 'webhook', duplicate: true }));
  assert.deepEqual(result, { delivery: 'webhook', duplicate: true });
});

test('submitLead surfaces the server error message', async () => {
  await assert.rejects(
    submitLead({}, 'fallback', 1000, async () => jsonResponse(400, { error: 'Enter a valid email address' })),
    /Enter a valid email address/,
  );
});

test('submitLead hides raw network failures behind the fallback', async () => {
  await assert.rejects(
    submitLead({}, 'Please try again.', 1000, async () => { throw new TypeError('Failed to fetch'); }),
    /Please try again\./,
  );
});

test('submitLead gives up at the deadline with a retry message', async () => {
  const hanging = (_input: string, init: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new Error('AbortError')));
    });
  await assert.rejects(submitLead({}, 'fallback', 20, hanging), /press send again/);
});

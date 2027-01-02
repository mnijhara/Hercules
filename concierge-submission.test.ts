import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { askConcierge } from './src/conciergeSubmission.ts';
import { createClientDisconnectSignal, signalWithDeadline } from './http-guards.ts';

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('askConcierge returns reply, fallback flag and string suggestions only', async () => {
  const result = await askConcierge('hi', 'slack', 1000, async () =>
    jsonResponse(200, { reply: 'Draft…', fallback: true, suggestions: ['a', 42, 'b', 'c', 'd'] }));
  assert.deepEqual(result, { reply: 'Draft…', fallback: true, suggestions: ['a', 'b', 'c'] });
});

test('askConcierge surfaces the server error and hides raw network failures', async () => {
  await assert.rejects(
    askConcierge('hi', 'slack', 1000, async () => jsonResponse(429, { error: 'Too many AI requests. Please try again shortly.' })),
    /Too many AI requests/,
  );
  await assert.rejects(
    askConcierge('hi', 'slack', 1000, async () => { throw new TypeError('Failed to fetch'); }),
    /temporarily unavailable/,
  );
});

test('askConcierge gives up at the deadline instead of spinning forever', async () => {
  const hanging = (_input: string, init: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new Error('AbortError')));
    });
  await assert.rejects(askConcierge('hi', 'slack', 20, hanging), /taking longer than usual/);
});

function fakeResponse() {
  const emitter = new EventEmitter();
  return Object.assign(emitter, { writableFinished: false });
}

test('disconnect signal aborts on premature response close, not on normal completion', () => {
  const gone = fakeResponse();
  const a = createClientDisconnectSignal(gone);
  gone.emit('close');
  assert.equal(a.signal.aborted, true);
  a.dispose();

  const done = fakeResponse();
  const b = createClientDisconnectSignal(done);
  done.writableFinished = true; // reply flushed, then 'close' is normal
  done.emit('close');
  assert.equal(b.signal.aborted, false);
  b.dispose();
  assert.equal(done.listenerCount('close'), 0);
});

test('dispose removes the close listener so a late close cannot abort', () => {
  const res = fakeResponse();
  const { signal, dispose } = createClientDisconnectSignal(res);
  dispose();
  res.emit('close');
  assert.equal(signal.aborted, false);
});

test('signalWithDeadline aborts on the caller signal or the deadline, whichever first', async () => {
  const caller = new AbortController();
  const byCaller = signalWithDeadline(caller.signal, 60_000);
  caller.abort();
  assert.equal(byCaller.aborted, true);

  const byDeadline = signalWithDeadline(new AbortController().signal, 10);
  await new Promise((resolve) => byDeadline.addEventListener('abort', resolve, { once: true }));
  assert.equal(byDeadline.aborted, true);
});

test('askConcierge turns a 429 into the exact wait, and ignores garbage waits', async () => {
  await assert.rejects(
    askConcierge('hi', 'slack', 1000, async () => jsonResponse(429, { error: 'Too many AI requests. Please try again shortly.', retryAfterSeconds: 45 })),
    /Too many AI requests\. Please try again in about 45 seconds\./,
  );
  await assert.rejects(
    askConcierge('hi', 'slack', 1000, async () => jsonResponse(429, { error: 'Too many AI requests.', retryAfterSeconds: 'soon' })),
    /^Error: Too many AI requests\.$/,
  );
});

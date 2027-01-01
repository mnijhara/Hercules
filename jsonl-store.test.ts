import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { appendJsonl, appendJsonlBounded, readJsonlTail } from './jsonl-store.ts';

async function tempStore(t: { after: (fn: () => Promise<void>) => void }) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'hercules-jsonl-'));
  t.after(async () => fs.rm(dir, { recursive: true, force: true }));
  return { dir, file: path.join(dir, 'analytics.jsonl') };
}

test('tail read returns the last records of a small file and tolerates junk lines', async (t) => {
  const { dir, file } = await tempStore(t);
  await appendJsonl(file, dir, { n: 1 });
  await fs.appendFile(file, 'not json\n');
  await appendJsonl(file, dir, { n: 2 });
  assert.deepEqual(await readJsonlTail(file), [{ n: 1 }, { n: 2 }]);
  assert.deepEqual(await readJsonlTail(path.join(dir, 'missing.jsonl')), []);
});

test('tail read is byte-bounded: a huge file yields only its newest complete lines', async (t) => {
  const { dir, file } = await tempStore(t);
  const line = (n: number) => JSON.stringify({ n, pad: 'x'.repeat(90) }) + '\n';
  await fs.writeFile(file, Array.from({ length: 1000 }, (_, i) => line(i)).join(''));
  const tail = await readJsonlTail<{ n: number }>(file, 1024, 20_000);
  assert.ok(tail.length > 0 && tail.length < 20, `expected a bounded tail, got ${tail.length}`);
  assert.equal(tail[tail.length - 1].n, 999);
  // No partial first line leaks in as a corrupt record.
  assert.ok(tail.every((record) => Number.isInteger(record.n)));
  void dir;
});

test('bounded append prunes oldest records past the cap and keeps the newest', async (t) => {
  const { dir, file } = await tempStore(t);
  const options = { maxBytes: 1024, keepBytes: 512 };
  for (let n = 0; n < 60; n += 1) {
    await appendJsonlBounded(file, dir, { n, pad: 'x'.repeat(40) }, options);
  }
  const { size } = await fs.stat(file);
  assert.ok(size <= options.maxBytes, `file grew past cap: ${size}`);
  const records = await readJsonlTail<{ n: number }>(file);
  assert.equal(records[records.length - 1].n, 59);
  assert.ok(records[0].n > 0, 'oldest records should have been pruned');
  // No temp files left behind by prunes.
  assert.deepEqual(await fs.readdir(dir), ['analytics.jsonl']);
});

test('concurrent bounded appends lose no records to a prune race', async (t) => {
  const { dir, file } = await tempStore(t);
  const options = { maxBytes: 4096, keepBytes: 2048 };
  await Promise.all(
    Array.from({ length: 40 }, (_, n) => appendJsonlBounded(file, dir, { n }, options)),
  );
  const records = await readJsonlTail<{ n: number }>(file);
  assert.deepEqual(
    records.map((record) => record.n).sort((a, b) => a - b),
    Array.from({ length: 40 }, (_, n) => n),
  );
});

test('a pre-existing oversized file is pruned on the next bounded append', async (t) => {
  const { dir, file } = await tempStore(t);
  const line = JSON.stringify({ n: 0, pad: 'x'.repeat(90) }) + '\n';
  await fs.writeFile(file, line.repeat(500)); // ~50 KB, as months of appends left it
  await appendJsonlBounded(file, dir, { n: 1 }, { maxBytes: 2048, keepBytes: 1024 });
  const { size } = await fs.stat(file);
  assert.ok(size <= 2048, `oversized file not pruned: ${size}`);
  const records = await readJsonlTail<{ n: number }>(file);
  assert.equal(records[records.length - 1].n, 1);
});

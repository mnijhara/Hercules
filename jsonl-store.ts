import { promises as fs } from 'fs';
import path from 'path';
import crypto from 'crypto';

/**
 * Bounded JSONL storage for the private data/ inbox.
 *
 * Analytics events arrive on an unauthenticated endpoint and used to be
 * appended forever: the file grew without limit on the same disk (and in
 * the same DATA_DIR) as the lead inbox, so months of events — or a flood
 * from many IPs, each inside its per-IP rate limit — could fill the disk
 * and break lead capture. The admin overview also read and parsed the
 * ENTIRE analytics and leads files on every load, then kept only the
 * last 20,000 lines / 30 days, so its memory and latency grew with total
 * history instead of with what it displays.
 *
 * Now: analytics appends are capped (oldest events pruned past the cap —
 * the dashboard only ever shows the last 30 days, so pruned history was
 * already invisible in the product), and overview reads only a bounded
 * tail of each file. Leads are NEVER pruned here: that file is the lead
 * inbox, and its retention is an owner decision, not a storage guard.
 */
export const ANALYTICS_MAX_BYTES = 20 * 1024 * 1024;
export const ANALYTICS_KEEP_BYTES = 10 * 1024 * 1024;
/** Most bytes the admin overview will read from either JSONL file. */
export const JSONL_TAIL_MAX_BYTES = 16 * 1024 * 1024;
export const JSONL_TAIL_MAX_LINES = 20_000;

function parseJsonl<T>(raw: string, maxLines: number): T[] {
  return raw
    .split('\n')
    .filter(Boolean)
    .slice(-maxLines)
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as T];
      } catch {
        return [];
      }
    });
}

/**
 * Raw text of the last `maxBytes` of a file, with the partial first line
 * dropped when the read starts mid-file. Returns '' for a missing/empty
 * file; other read errors also yield '' (the overview treats an
 * unreadable inbox as empty rather than crashing, as before).
 */
async function readTailText(filePath: string, maxBytes: number): Promise<string> {
  let handle;
  try {
    handle = await fs.open(filePath, 'r');
    const { size } = await handle.stat();
    if (size === 0) return '';
    const length = Math.min(size, maxBytes);
    const start = size - length;
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, start);
    const raw = buffer.subarray(0, bytesRead).toString('utf8');
    if (start === 0) return raw;
    const firstNewline = raw.indexOf('\n');
    return firstNewline === -1 ? '' : raw.slice(firstNewline + 1);
  } catch {
    return '';
  } finally {
    await handle?.close().catch(() => undefined);
  }
}

/**
 * Last `maxLines` records of a JSONL file, reading at most `maxBytes`
 * from its end — overview cost stays bounded however large the file gets.
 */
export async function readJsonlTail<T>(
  filePath: string,
  maxBytes: number = JSONL_TAIL_MAX_BYTES,
  maxLines: number = JSONL_TAIL_MAX_LINES,
): Promise<T[]> {
  return parseJsonl<T>(await readTailText(filePath, maxBytes), maxLines);
}

export async function appendJsonl(
  filePath: string,
  dataDir: string,
  value: Record<string, unknown>,
): Promise<void> {
  await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
  await fs.appendFile(filePath, JSON.stringify(value) + '\n', { encoding: 'utf8', mode: 0o600 });
}

// Appends to the same bounded file serialize in-process, so a prune
// (read tail -> write temp -> rename) cannot race another append and
// lose it. Like the rate limiter and lead dedupe, this is per-instance:
// run one server instance per DATA_DIR.
const appendChains = new Map<string, Promise<void>>();

export interface BoundedAppendOptions {
  maxBytes: number;
  keepBytes: number;
}

/**
 * Append one record, first pruning the file to its newest ~`keepBytes`
 * when it would grow past `maxBytes`. The prune writes a temp file in
 * the same directory (mode 0600, like the inbox itself) and renames it
 * over the original, so a crash mid-prune leaves either the old file or
 * the pruned one — never a half-written inbox.
 */
export function appendJsonlBounded(
  filePath: string,
  dataDir: string,
  value: Record<string, unknown>,
  options: BoundedAppendOptions,
): Promise<void> {
  const task = async (): Promise<void> => {
    const line = JSON.stringify(value) + '\n';
    await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
    const size = await fs.stat(filePath).then((stat) => stat.size, () => 0);
    if (size > 0 && size + Buffer.byteLength(line) > options.maxBytes) {
      const keepBytes = Math.max(0, Math.min(options.keepBytes, options.maxBytes));
      const kept = await readTailText(filePath, keepBytes);
      const tempPath = path.join(
        dataDir,
        `.${path.basename(filePath)}.tmp-${process.pid}-${crypto.randomUUID()}`,
      );
      try {
        await fs.writeFile(tempPath, kept, { encoding: 'utf8', mode: 0o600 });
        await fs.rename(tempPath, filePath);
      } catch (error) {
        await fs.rm(tempPath, { force: true }).catch(() => undefined);
        throw error;
      }
    }
    await fs.appendFile(filePath, line, { encoding: 'utf8', mode: 0o600 });
  };
  const previous = appendChains.get(filePath) ?? Promise.resolve();
  const current = previous.then(task, task);
  appendChains.set(filePath, current);
  void current
    .catch(() => undefined)
    .finally(() => {
      if (appendChains.get(filePath) === current) appendChains.delete(filePath);
    });
  return current;
}

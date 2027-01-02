/**
 * Exact 429 wait for visitor-facing messages. The server sends
 * Retry-After (RFC 9110 delay-seconds) and mirrors it as a
 * retryAfterSeconds body field; "try again shortly" left visitors
 * guessing and retrying into the same limit. Header wins, body is the
 * fallback (a proxy may strip unknown headers), and the value is
 * clamped because it is still network input: a bogus huge wait must
 * not tell a visitor to come back next week.
 */
const MAX_RETRY_AFTER_SECONDS = 3600;

function clampSeconds(value: number): number | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.min(MAX_RETRY_AFTER_SECONDS, Math.max(1, Math.ceil(value)));
}

export function parseRetryAfterSeconds(
  headerValue: string | null,
  bodyValue: unknown,
  now: number = Date.now(),
): number | null {
  const header = headerValue?.trim();
  if (header) {
    if (/^\d+$/.test(header)) return clampSeconds(Number(header));
    // HTTP-date form (our server sends delay-seconds, but a proxy or a
    // future endpoint may not): convert against the local clock.
    const when = Date.parse(header);
    if (Number.isFinite(when)) return clampSeconds((when - now) / 1000);
  }
  return typeof bodyValue === 'number' ? clampSeconds(bodyValue) : null;
}

/** Replace a vague "try again shortly/later" tail with the exact wait. */
export function withRetryWait(message: string, retryAfterSeconds: number | null): string {
  if (!retryAfterSeconds) return message;
  const base = message.replace(/\s*Please try again (?:shortly|later)\.?$/i, '').trimEnd();
  const wait =
    retryAfterSeconds === 1
      ? 'about 1 second'
      : retryAfterSeconds < 60
        ? `about ${retryAfterSeconds} seconds`
        : retryAfterSeconds < 120
          ? 'about a minute'
          : `about ${Math.ceil(retryAfterSeconds / 60)} minutes`;
  return `${base} Please try again in ${wait}.`;
}

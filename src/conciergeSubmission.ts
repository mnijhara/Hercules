/**
 * Concierge request with a deadline, mirroring leadSubmission. The demo
 * previously awaited fetch() with no timeout: on a stalled connection the
 * "Preparing a structured response…" indicator spun forever and the input
 * stayed disabled, with reload as the only recovery. The deadline is
 * deliberately longer than the server's worst case — the AI router and
 * then the direct Gemini fallback each get AI_ROUTER_TIMEOUT_MS, which
 * the server clamps to at most 60s (http-guards.parseTimeoutMs) — so the
 * server's own reply (including its deterministic fallback) almost always
 * arrives first, and aborting here, which also cancels the upstream AI
 * call server-side, only bounds a truly stalled connection.
 */
import { parseRetryAfterSeconds, withRetryWait } from './retryAfter.ts';

export interface ConciergeResult {
  reply: string;
  fallback: boolean;
  suggestions: string[];
}

export const CONCIERGE_TIMEOUT_MS = 130_000;

type FetchImpl = (input: string, init: RequestInit) => Promise<Response>;

export async function askConcierge(
  message: string,
  channel: string,
  timeoutMs: number = CONCIERGE_TIMEOUT_MS,
  fetchImpl: FetchImpl = (input, init) => fetch(input, init),
): Promise<ConciergeResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let serverError: Error | null = null;
  try {
    const response = await fetchImpl('/api/concierge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, context: { channel, surface: 'website-demo' } }),
      signal: controller.signal,
    });
    const data = (await response.json().catch(() => ({}))) as {
      reply?: unknown;
      fallback?: unknown;
      suggestions?: unknown;
      error?: unknown;
      retryAfterSeconds?: unknown;
    };
    if (!response.ok) {
      const message =
        typeof data.error === 'string' && data.error
          ? data.error
          : 'Hercules AI is temporarily unavailable.';
      serverError = new Error(response.status === 429
        ? withRetryWait(message, parseRetryAfterSeconds(response.headers.get('Retry-After'), data.retryAfterSeconds))
        : message);
      throw serverError;
    }
    return {
      reply:
        typeof data.reply === 'string' && data.reply
          ? data.reply
          : 'Hercules AI returned no response. Please try again.',
      fallback: data.fallback === true,
      // Only strings may reach the suggestion chips' render.
      suggestions: Array.isArray(data.suggestions)
        ? data.suggestions.filter((item): item is string => typeof item === 'string').slice(0, 3)
        : [],
    };
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error('This is taking longer than usual. Please try again.');
    }
    // Server-sent errors keep their message; a raw network failure
    // ("Failed to fetch" / "Load failed") is not shown to visitors.
    if (serverError) throw serverError;
    throw new Error('Hercules AI is temporarily unavailable.');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Shared lead-form submission with a deadline. The forms previously
 * awaited fetch() with no timeout: on a stalled connection the button
 * spun forever, and the only recovery (reload / resubmit) could store
 * the same lead twice. Now a submission gives up after 15s — longer
 * than the server's own 10s webhook timeout, so the server has almost
 * always finished — with a retry message, and the server deduplicates
 * an identical retry (see http-guards.createRecentLeadDedupe), so
 * pressing send again never creates a second lead or webhook.
 */
import { parseRetryAfterSeconds, withRetryWait } from './retryAfter.ts';

export interface LeadSubmissionResult {
  delivery: 'webhook' | 'local_inbox';
  duplicate: boolean;
}

export const LEAD_SUBMIT_TIMEOUT_MS = 15_000;

type FetchImpl = (input: string, init: RequestInit) => Promise<Response>;

export async function submitLead(
  payload: Record<string, unknown>,
  fallbackMessage: string,
  timeoutMs: number = LEAD_SUBMIT_TIMEOUT_MS,
  fetchImpl: FetchImpl = (input, init) => fetch(input, init),
): Promise<LeadSubmissionResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let serverError: Error | null = null;
  try {
    const response = await fetchImpl('/api/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = (await response.json().catch(() => ({}))) as {
      delivery?: unknown;
      duplicate?: unknown;
      error?: unknown;
      retryAfterSeconds?: unknown;
    };
    if (!response.ok) {
      const message = typeof data.error === 'string' && data.error ? data.error : fallbackMessage;
      serverError = new Error(response.status === 429
        ? withRetryWait(message, parseRetryAfterSeconds(response.headers.get('Retry-After'), data.retryAfterSeconds))
        : message);
      throw serverError;
    }
    return {
      delivery: data.delivery === 'webhook' ? 'webhook' : 'local_inbox',
      duplicate: data.duplicate === true,
    };
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(
        'This is taking longer than usual. Please press send again — if your first request already reached us, it will not create a duplicate.',
      );
    }
    // Server-sent errors keep their message; a raw network failure
    // ("Failed to fetch" / "Load failed") is not shown to visitors.
    if (serverError) throw serverError;
    throw new Error(fallbackMessage);
  } finally {
    clearTimeout(timer);
  }
}

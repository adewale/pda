import type { ConversationRetryPolicy } from "@earendil-works/pi-durable";

/**
 * pi's retries of a failed model call. pi waits `baseDelayMs × 2^(n−1)`
 * before retry n and adds no jitter of its own, and it copies the policy once
 * when it opens, so the policy can't vary per attempt. Jitter therefore lives
 * in the base: each agent's is fixed, from its id, somewhere in
 * [`BASE_DELAY_MS.min`, `min + span`). Agents that meet the same failure at
 * the same moment, such as the shared demo lane's 529, retry at different
 * times; one agent's schedule stays what pi stores and the page counts down
 * to. The base is never below the minimum, so five retries always wait at
 * least 31 seconds (decision 60), and never more than half again.
 */
export const RETRY_LIMIT = 5;
export const BASE_DELAY_MS = { min: 1_000, span: 500 } as const;

/** The retry policy for the agent whose Durable Object id is `agent`: the same id, the same policy. */
export function retryPolicy(agent: string): ConversationRetryPolicy {
  return { enabled: true, maxRetries: RETRY_LIMIT, baseDelayMs: BASE_DELAY_MS.min + (fnv1a(agent) % BASE_DELAY_MS.span) };
}

/** The waits before each retry under `policy`, as pi computes them (`retryDelayMs`, below its 60-second cap). */
export function retrySchedule(policy: ConversationRetryPolicy): number[] {
  return Array.from({ length: policy.maxRetries }, (_, n) => policy.baseDelayMs * 2 ** n);
}

/** 32-bit FNV-1a: a stable, evenly spread number from a string, with no randomness to replay. */
function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

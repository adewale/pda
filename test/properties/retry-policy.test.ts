import { describe, expect, it } from "vitest";
import { retryDelayMs } from "@earendil-works/pi-ai/utils/retry";
import { BASE_DELAY_MS, RETRY_LIMIT, retryPolicy, retrySchedule } from "../../src/retry-policy";
import { gs, property } from "./hegel";

/**
 * pi's retry policy (`src/retry-policy.ts`): a base delay fixed per agent,
 * from its Durable Object id. For any id, the policy is the same each time,
 * its base lies in the range, and the waits pi derives from it keep decision
 * 60's floor of 31 seconds over five retries, at most half again.
 */

const ids = gs.oneOf(gs.text(), gs.fromRegex("[0-9a-f]{64}", { fullmatch: true }));
const total = (waits: readonly number[]) => waits.reduce((sum, wait) => sum + wait, 0);

describe("the retry policy", () => {
  it("is the same for the same agent, with a whole base in its range, and waits pi computes as we say", property((tc) => {
    const id = tc.draw(ids);
    const policy = retryPolicy(id);
    expect(retryPolicy(id)).toEqual(policy);
    expect(policy).toMatchObject({ enabled: true, maxRetries: RETRY_LIMIT });
    expect(Number.isSafeInteger(policy.baseDelayMs)).toBe(true);
    expect(policy.baseDelayMs).toBeGreaterThanOrEqual(BASE_DELAY_MS.min);
    expect(policy.baseDelayMs).toBeLessThan(BASE_DELAY_MS.min + BASE_DELAY_MS.span);
    const waits = retrySchedule(policy);
    // pi's own arithmetic, attempt by attempt: the schedule is what pi stores and the page counts down to.
    expect(waits).toEqual(waits.map((_, n) => retryDelayMs(policy, n + 1)));
    expect(total(waits)).toBeGreaterThanOrEqual(31_000);
    expect(total(waits)).toBeLessThan(31_000 * 1.5);
  }));

  it("spreads agents across the range, so a failure they share isn't retried by all at once", () => {
    // Ids shaped as Durable Object ids, the same each run.
    const bases = Array.from({ length: 200 }, (_, i) => retryPolicy(i.toString(16).padStart(64, "0")).baseDelayMs);
    const quarter = BASE_DELAY_MS.span / 4;
    for (let q = 0; q < 4; q++) {
      const low = BASE_DELAY_MS.min + q * quarter;
      expect(bases.filter((base) => base >= low && base < low + quarter).length, `bases in [${low}, ${low + quarter})`).toBeGreaterThan(20);
    }
  });
});

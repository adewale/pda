/**
 * Vendor errors in words (decision 60): each vendor's error as pi records it
 * (`test/fixtures/model-errors.ts`), described for a person, with pi's own
 * reading of the text, whether to retry and whether the context overflowed,
 * held to what each case should get.
 */
import { describe, expect, it } from "vitest";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import { isContextOverflow } from "@earendil-works/pi-ai/utils/overflow";
import { isRetryableAssistantError } from "@earendil-works/pi-ai/utils/retry";
import { describeModelError, readVendorError } from "../src/model-errors";
import { modelErrorCode, modelErrorText } from "../src/model-router";
import { MODEL_ERRORS } from "./fixtures/model-errors";

function failed(errorMessage: string): AssistantMessage {
  return {
    role: "assistant", content: [], api: "anthropic-messages", provider: "anthropic", model: "m", stopReason: "error", errorMessage, timestamp: 1,
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } }
  };
}

describe("a vendor's error, as the router stores it", () => {
  for (const each of MODEL_ERRORS) {
    it(`${each.name}: in words, retried ${each.retry ? "" : "not "}as it should be, overflow ${each.overflow ? "" : "not "}seen`, () => {
      const out = modelErrorText(failed(each.text), each.vendor);
      const status = readVendorError(each.text)!.status!;
      expect(out.errorMessage).toMatch(new RegExp(`^${each.vendor} answered HTTP ${status} `));
      // No JSON left for a person to read.
      expect(out.errorMessage).not.toMatch(/[{}]|\\"/);
      expect(isRetryableAssistantError(out), "pi retries").toBe(each.retry);
      expect(isContextOverflow(out), "pi sees an overflow").toBe(each.overflow);
      // The turn log's code reads the same from the words.
      expect(modelErrorCode(out)).toBe(each.code ?? `http_${status}`);
      expect(modelErrorCode(out)).toBe(modelErrorCode(failed(each.text)));
    });
  }

  it("retries Google's per-minute limit, which its own words would have pi treat as lasting", () => {
    const quota = MODEL_ERRORS.find((each) => each.name === "Gemini per-minute quota, nested")!;
    expect(isRetryableAssistantError(failed(quota.text))).toBe(false);
    const out = modelErrorText(failed(quota.text), "Gemini");
    expect(out.errorMessage).toBe(
      "Gemini answered HTTP 429 (RESOURCE_EXHAUSTED): the per-minute limit of 250000 input tokens for gemini-4-hydrogen on the free tier is reached. It asked to wait 10 seconds."
    );
    expect(isRetryableAssistantError(out)).toBe(true);
  });

  it("keeps the vendor's text when words would change how pi reads it", () => {
    // Anthropic's internal error as an event mid-stream: pi retries it by its JSON, which a sentence wouldn't carry.
    const raw = `{"type":"error","error":{"type":"api_error","message":"Unable to complete this request right now. Please try again."}}`;
    expect(isRetryableAssistantError(failed(raw))).toBe(true);
    expect(modelErrorText(failed(raw), "Anthropic").errorMessage).toBe(raw);
    // The page still reads it in words.
    expect(describeModelError(raw).text).toBe(`Anthropic reported an error (api_error): "Unable to complete this request right now. Please try again."`);
  });

  it("leaves text that isn't a vendor's error, and an answer, as they are", () => {
    for (const text of ["Gemini refused your key. Model calls are stopped until you add a working key in Settings.", "Model execution failed (User Input Error): messages.10: system content must contain at least one block", "The model stream ended without a recorded outcome."]) {
      expect(modelErrorText(failed(text), "Anthropic").errorMessage).toBe(text);
    }
    const answer = { ...failed(""), stopReason: "stop" as const, errorMessage: undefined };
    expect(modelErrorText(answer, "Anthropic")).toBe(answer);
  });

  it("describes a description as itself, so the page can describe what the router already did", () => {
    for (const each of MODEL_ERRORS) {
      const once = describeModelError(each.text, each.vendor).text;
      expect(describeModelError(once).text).toBe(once);
    }
  });

  it("names a long wait in minutes or hours", () => {
    const perDay = MODEL_ERRORS.find((each) => each.name === "Gemini per-day quota")!;
    expect(describeModelError(perDay.text).text).toMatch(/It asked to wait 1 hour\.$/);
  });
});

/**
 * Failed model attempts on the page (decision 60): pi records every attempt,
 * so a run of them shows once, as one card or a quiet line.
 */
import { describe, expect, it } from "vitest";
import type { TranscriptMessage } from "../../src/protocol";
import { failedRuns } from "../../src/ui/failures";
import { MODEL_ERRORS } from "../fixtures/model-errors";

const error = (name: string) => MODEL_ERRORS.find((each) => each.name === name)!.text;
const BUSY = error("Gemini high demand, nested");
const QUOTA = error("Gemini per-minute quota, nested");
const user = (id: string): TranscriptMessage => ({ id, role: "user", parts: [{ type: "text", text: "Say hello" }], timestamp: 1 });
const attempt = (id: string, text: string): TranscriptMessage => ({ id, role: "assistant", parts: [], timestamp: 2, error: text });
const answer = (id: string): TranscriptMessage => ({ id, role: "assistant", parts: [{ type: "text", text: "Hello" }], timestamp: 3 });

describe("failed attempts in a row", () => {
  it("fold into one run, the same error counted once", () => {
    const runs = failedRuns([user("u"), attempt("a", BUSY), attempt("b", BUSY), attempt("c", BUSY)], false);
    expect([...runs.keys()]).toEqual(["a"]);
    const run = runs.get("a")!;
    expect(run.ids).toEqual(["a", "b", "c"]);
    expect(run.outcome).toBe("failed");
    expect(run.errors).toHaveLength(1);
    expect(run.errors[0]!.count).toBe(3);
    expect(run.last).toMatch(/^Gemini answered HTTP 503 \(UNAVAILABLE\): "This model is currently experiencing high demand/);
  });

  it("keep each different error, in order, and end on the last", () => {
    const run = failedRuns([user("u"), attempt("a", BUSY), attempt("b", BUSY), attempt("c", QUOTA), attempt("d", BUSY)], false).get("a")!;
    expect(run.errors.map((each) => each.count)).toEqual([2, 1, 1]);
    expect(run.last).toBe(run.errors[2]!.text);
  });

  it("are answered when a later attempt answers, and retrying while pi waits to try again", () => {
    expect(failedRuns([user("u"), attempt("a", BUSY), answer("z")], false).get("a")!.outcome).toBe("answered");
    expect(failedRuns([user("u"), attempt("a", BUSY)], true).get("a")!.outcome).toBe("retrying");
    // Only the last run can be the one pi is retrying.
    expect(failedRuns([user("u"), attempt("a", BUSY), user("v"), attempt("b", BUSY)], true).get("a")!.outcome).toBe("failed");
  });

  it("leave an answer that broke off with words in it on its own", () => {
    const partial: TranscriptMessage = { id: "p", role: "assistant", parts: [{ type: "text", text: "Half an ans" }], timestamp: 2, error: BUSY };
    expect(failedRuns([user("u"), partial, attempt("a", BUSY)], false).has("p")).toBe(false);
  });
});

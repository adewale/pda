import type { TranscriptMessage } from "../protocol";
import { describeModelError } from "../model-errors";

/**
 * pi appends every failed model attempt to the transcript, retries included
 * (pi-durable's generation, decision 60), so one message the model never
 * answered can leave a run of failed attempts. The page shows each run once:
 * one card when the answer failed, a quiet line when a retry answered, and
 * a quiet line while pi is still retrying.
 */

/** One error, said by `count` attempts in a row. */
export type AttemptError = { readonly text: string; readonly count: number };

/** A run of failed attempts, as the page shows it. */
export type FailedRun = {
  /** Every attempt's message id, in order. */
  readonly ids: readonly string[];
  /** The last attempt's error, described. */
  readonly last: string;
  /** The attempts' errors in order, a repeat folded into its count. */
  readonly errors: readonly AttemptError[];
  /** `answered`: a later attempt answered. `retrying`: pi is waiting to try again. `failed`: no attempt answered. */
  readonly outcome: "answered" | "retrying" | "failed";
};

/** An assistant message with an error and nothing a person reads: no text and no tool call. */
export function isFailedAttempt(message: TranscriptMessage): boolean {
  if (message.role !== "assistant" || !message.error) return false;
  return !message.parts.some((part) => (part.type === "text" && part.text.trim() !== "") || part.type === "tool-call");
}

/**
 * The runs of failed attempts in `messages`, keyed by the first attempt's id.
 * `retrying` says pi is waiting to try the last run again.
 */
export function failedRuns(messages: readonly TranscriptMessage[], retrying: boolean): Map<string, FailedRun> {
  const runs = new Map<string, FailedRun>();
  let index = 0;
  while (index < messages.length) {
    if (!isFailedAttempt(messages[index]!)) {
      index++;
      continue;
    }
    const start = index;
    while (index < messages.length && isFailedAttempt(messages[index]!)) index++;
    const attempts = messages.slice(start, index);
    const next = messages[index];
    const errors: AttemptError[] = [];
    for (const attempt of attempts) {
      const text = describeModelError("error" in attempt ? (attempt.error ?? "") : "").text;
      const previous = errors.at(-1);
      if (previous && previous.text === text) errors[errors.length - 1] = { text, count: previous.count + 1 };
      else errors.push({ text, count: 1 });
    }
    const outcome = next?.role === "assistant" ? "answered" : next === undefined && retrying ? "retrying" : "failed";
    runs.set(attempts[0]!.id, { ids: attempts.map((attempt) => attempt.id), last: errors.at(-1)!.text, errors, outcome });
  }
  return runs;
}

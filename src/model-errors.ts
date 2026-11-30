import { show, shown } from "./diagnostic.ts";

/**
 * A model vendor's error, as pi records it, in one sentence (decision 60).
 *
 * pi keeps the vendor's error body as its error text, in each SDK's own
 * wrapping: Anthropic's `529 {json}`, OpenAI's `OpenAI API error (429):
 * {json}`, and Google's JSON, which Google's SDK nests as a string inside
 * another JSON object when a streamed request fails. Shown as is, a person
 * reads escaped JSON. This reads the three shapes and says who answered,
 * the HTTP status, the vendor's code and its own words, and how long it
 * asked to wait; any other text is left as it is.
 *
 * Pure, and free of pi, so the page can describe errors recorded before it
 * existed. The router keeps pi's own reading of the text (retry, context
 * overflow) unchanged; see `modelErrorText` in `src/model-router.ts`.
 */

/** The vendor's error, read from pi's text. */
export type VendorError = {
  /** Who answered: "Anthropic", "OpenAI", "Gemini". */
  readonly vendor: string;
  readonly status: number | null;
  /** The vendor's own code or type: `overloaded_error`, `rate_limit_exceeded`, `RESOURCE_EXHAUSTED`. */
  readonly code: string | null;
  /** The vendor's own words. */
  readonly message: string;
  /** How long the vendor asked to wait, in seconds, when it said. */
  readonly retryAfterSeconds: number | null;
  /** A Google quota that resets each minute: retrying after the wait is expected to work. */
  readonly perMinuteQuota: { readonly id: string; readonly limit: string | null; readonly measure: string; readonly model: string | null; readonly freeTier: boolean } | null;
};

/**
 * The sentence a person reads, and whether a retry is expected to help when that differs from what the vendor's
 * wording suggests. Text that isn't a vendor's error (our own sentences, a gateway's) comes back as it was.
 */
export type DescribedError = { readonly text: string; readonly retryable?: boolean };

type Json = Record<string, unknown>;

function object(value: unknown): Json | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

function parse(text: string): Json | null {
  try {
    return object(JSON.parse(text));
  } catch {
    return null;
  }
}

function string(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function status(value: unknown): number | null {
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && Number.isInteger(number) && number >= 100 && number <= 599 ? number : null;
}

/** Google's `RetryInfo.retryDelay` ("10s", "10.4s") or the "Please retry in 10.43s" its message carries, rounded up. */
function googleRetryAfter(details: readonly unknown[], message: string): number | null {
  for (const detail of details) {
    const entry = object(detail);
    if (entry?.["@type"] !== "type.googleapis.com/google.rpc.RetryInfo") continue;
    const delay = string(entry.retryDelay);
    const seconds = delay ? Number(/^([\d.]+)s$/.exec(delay)?.[1]) : NaN;
    if (Number.isFinite(seconds)) return Math.ceil(seconds);
  }
  const said = /retry in ([\d.]+)\s*s/i.exec(message)?.[1];
  return said && Number.isFinite(Number(said)) ? Math.ceil(Number(said)) : null;
}

/** A Google quota from `QuotaFailure` whose id says it resets each minute. */
function googlePerMinuteQuota(details: readonly unknown[]): VendorError["perMinuteQuota"] {
  for (const detail of details) {
    const entry = object(detail);
    if (entry?.["@type"] !== "type.googleapis.com/google.rpc.QuotaFailure" || !Array.isArray(entry.violations)) continue;
    for (const item of entry.violations) {
      const violation = object(item);
      const id = string(violation?.quotaId);
      if (!violation || !id || !/PerMinute/i.test(id)) continue;
      const metric = string(violation.quotaMetric) ?? id;
      const measure = /input_token|InputTokens/i.test(metric) ? "input tokens" : /output_token|OutputTokens/i.test(metric) ? "output tokens" : /request/i.test(metric) ? "requests" : "units";
      const dimensions = object(violation.quotaDimensions);
      return { id, limit: string(violation.quotaValue), measure, model: string(dimensions?.model), freeTier: /free_?tier/i.test(`${id} ${metric}`) };
    }
  }
  return null;
}

/** Google's `{ error: { code, message, status, details } }`, unwrapping the copy its SDK nests inside `message`. */
function readGoogle(body: Json): VendorError | null {
  let error = object(body.error);
  if (!error) return null;
  const nested = typeof error.message === "string" ? parse(error.message.trim()) : null;
  const inner = nested ? object(nested.error) : null;
  if (inner) error = inner;
  const message = string(error.message);
  if (!message) return null;
  const details = Array.isArray(error.details) ? error.details : [];
  return {
    vendor: "Gemini",
    status: status(error.code),
    code: string(error.status),
    message,
    retryAfterSeconds: googleRetryAfter(details, message),
    perMinuteQuota: status(error.code) === 429 ? googlePerMinuteQuota(details) : null
  };
}

/** The vendor's error in pi's text, or null when the text isn't one of the three shapes. */
export function readVendorError(text: string): VendorError | null {
  const trimmed = text.trim();
  // OpenAI: `OpenAI API error (429): {"message", "type", "code"}`.
  const openai = /^OpenAI API error \((\d{3})\):\s*(\{[\s\S]*\})$/.exec(trimmed);
  if (openai) {
    const body = parse(openai[2]!);
    const error = object(body?.error) ?? body;
    const message = string(error?.message);
    if (!message) return null;
    const wait = /try again in ([\d.]+)\s*s\b/i.exec(message)?.[1];
    return { vendor: "OpenAI", status: status(openai[1]), code: string(error?.code) ?? string(error?.type), message, retryAfterSeconds: wait ? Math.ceil(Number(wait)) : null, perMinuteQuota: null };
  }
  // Anthropic: `529 {"type":"error","error":{"type","message"}}`, or the body alone for an error event mid-stream.
  const anthropic = /^(?:(\d{3})\s+)?(\{[\s\S]*\})$/.exec(trimmed);
  if (anthropic) {
    const body = parse(anthropic[2]!);
    if (body?.type === "error") {
      const error = object(body.error);
      const message = string(error?.message);
      if (!message) return null;
      return { vendor: "Anthropic", status: status(anthropic[1]), code: string(error?.type), message, retryAfterSeconds: null, perMinuteQuota: null };
    }
    if (body && !anthropic[1]) return readGoogle(body);
  }
  return null;
}

/** A wait in the unit a person would use: "10 seconds", "2 minutes", "1 hour". */
function duration(seconds: number): ReturnType<typeof shown> {
  if (seconds < 120) return show.count(seconds, shown`second`, shown`seconds`);
  if (seconds < 3600) return show.count(Math.ceil(seconds / 60), shown`minute`, shown`minutes`);
  return show.count(Math.ceil(seconds / 3600), shown`hour`, shown`hours`);
}

/**
 * The sentence for pi's error text: the vendor's error described, or the
 * text as it was. `vendor` names who answered when the caller knows it (the
 * router does); otherwise it comes from the shape.
 */
export function describeModelError(text: string, vendor?: string): DescribedError {
  const error = readVendorError(text);
  if (!error) return { text };
  const who = show.name(vendor ?? error.vendor);
  const answered = error.status === null ? shown`${who} reported an error` : shown`${who} answered ${show.status(error.status)}`;
  const code = error.code ? shown` (${show.code(error.code)})` : shown``;
  const wait = error.retryAfterSeconds === null ? shown`` : shown` It asked to wait ${duration(error.retryAfterSeconds)}.`;
  const quota = error.perMinuteQuota;
  if (quota) {
    // Google's own words for a per-minute limit speak of quota and billing, which pi reads as a lasting limit and
    // doesn't retry. This one resets within the minute, so the sentence says so in words pi retries (decision 60).
    const limit = quota.limit ? shown`${show.name(quota.limit)} ` : shown``;
    const model = quota.model ? shown` for ${show.name(quota.model)}` : shown``;
    const tier = quota.freeTier ? shown` on the free tier` : shown``;
    return { text: shown`${answered}${code}: the per-minute limit of ${limit}${show.name(quota.measure)}${model}${tier} is reached.${wait}`, retryable: true };
  }
  return { text: shown`${answered}${code}: ${show.text(error.message, 600)}${wait}` };
}

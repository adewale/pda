/**
 * Model errors as pi records them, one per vendor case: each SDK's wrapping of
 * the vendor's error body, captured from pi-ai 1.6.1's providers answering
 * these bodies (Google's nested copy as production showed it on 30 November
 * 2026). `retry` is whether a retry should follow; `overflow` whether the
 * context was too long.
 */
/** Google's 429 for a used-up quota, with its `QuotaFailure` and `RetryInfo`, as Gemini 4 Hydrogen's free tier sent it. */
export const googleQuotaBody = (quotaId: string, retry: string) => ({
  error: {
    code: 429,
    message:
      "You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://ai.dev/rate-limit. \n* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_input_token_count, limit: 250000, model: gemini-4-hydrogen\nPlease retry in 10.431101445s.",
    status: "RESOURCE_EXHAUSTED",
    details: [
      { "@type": "type.googleapis.com/google.rpc.Help", links: [{ description: "Learn more about Gemini API quotas", url: "https://aistudio.google.com/docs/rate-limits" }] },
      {
        "@type": "type.googleapis.com/google.rpc.QuotaFailure",
        violations: [
          {
            quotaMetric: "generativelanguage.googleapis.com/generate_content_free_tier_input_token_count",
            quotaId,
            quotaDimensions: { model: "gemini-4-hydrogen", location: "global" },
            quotaValue: "250000"
          }
        ]
      },
      { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: retry }
    ]
  }
});

/** Google's SDK on a failed streamed request: the body's text, pretty-printed, as `message` in another JSON object. */
const nestedGoogle = (body: object, statusText: string) =>
  JSON.stringify({ error: { message: `${JSON.stringify(body, null, 2)}\n`, code: (body as { error: { code: number } }).error.code, status: statusText } });

export type ModelErrorCase = {
  readonly name: string;
  readonly vendor: string;
  readonly text: string;
  readonly retry: boolean;
  readonly overflow: boolean;
  /** The turn log's code, when it isn't `http_<status>`. */
  readonly code?: string;
};

export const MODEL_ERRORS: readonly ModelErrorCase[] = [
  { name: "Anthropic overloaded", vendor: "Anthropic", retry: true, overflow: false, text: `529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"},"request_id":"req_011CXYZ"}` },
  { name: "Anthropic rate limit", vendor: "Anthropic", retry: true, overflow: false, text: `429 {"type":"error","error":{"type":"rate_limit_error","message":"This request would exceed the rate limit for your organization of 30,000 input tokens per minute."},"request_id":"req_011CXYZ"}` },
  { name: "Anthropic credit balance", vendor: "Anthropic", retry: false, overflow: false, text: `400 {"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits."},"request_id":"req_011CXYZ"}` },
  { name: "Anthropic prompt too long", vendor: "Anthropic", retry: false, overflow: true, code: "context_too_long", text: `400 {"type":"error","error":{"type":"invalid_request_error","message":"prompt is too long: 1050123 tokens > 1000000 maximum"},"request_id":"req_011CXYZ"}` },
  { name: "OpenAI rate limit", vendor: "OpenAI", retry: true, overflow: false, text: `OpenAI API error (429): {"message":"Rate limit reached for gpt-6.1-sol in organization org-abc on tokens per min (TPM): Limit 30000, Used 29000, Requested 2000. Please try again in 2s. Visit https://platform.openai.com/account/rate-limits to learn more.","type":"tokens","param":null,"code":"rate_limit_exceeded"}` },
  { name: "OpenAI insufficient quota", vendor: "OpenAI", retry: false, overflow: false, text: `OpenAI API error (429): {"message":"You exceeded your current quota, please check your plan and billing details. For more information on this error, read the docs: https://platform.openai.com/docs/guides/error-codes/api-errors.","type":"insufficient_quota","param":null,"code":"insufficient_quota"}` },
  { name: "OpenAI overloaded", vendor: "OpenAI", retry: true, overflow: false, text: `OpenAI API error (503): {"message":"The server is overloaded or not ready yet.","type":"server_error","param":null,"code":null}` },
  { name: "OpenAI context too long", vendor: "OpenAI", retry: false, overflow: true, code: "context_too_long", text: `OpenAI API error (400): {"message":"Your input exceeds the context window of this model. Please adjust your input and try again.","type":"invalid_request_error","param":"input","code":"context_length_exceeded"}` },
  { name: "Gemini high demand", vendor: "Gemini", retry: true, overflow: false, text: `{"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.","status":"UNAVAILABLE"}}` },
  { name: "Gemini high demand, nested", vendor: "Gemini", retry: true, overflow: false, text: nestedGoogle({ error: { code: 503, message: "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.", status: "UNAVAILABLE" } }, "Service Unavailable") },
  { name: "Gemini per-minute quota, nested", vendor: "Gemini", retry: true, overflow: false, text: nestedGoogle(googleQuotaBody("GenerateContentInputTokensPerModelPerMinute-FreeTier", "10s"), "Too Many Requests") },
  { name: "Gemini per-day quota", vendor: "Gemini", retry: false, overflow: false, text: JSON.stringify(googleQuotaBody("GenerateRequestsPerDayPerProjectPerModel-FreeTier", "3600s")) },
  { name: "Gemini bad key", vendor: "Gemini", retry: false, overflow: false, code: "key_refused", text: `{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT","details":[{"@type":"type.googleapis.com/google.rpc.ErrorInfo","reason":"API_KEY_INVALID","domain":"googleapis.com"}]}}` },
  { name: "Gemini context too long", vendor: "Gemini", retry: false, overflow: true, code: "context_too_long", text: `{"error":{"code":400,"message":"The input token count (1100000) exceeds the maximum number of tokens allowed (1048576).","status":"INVALID_ARGUMENT"}}` }
];

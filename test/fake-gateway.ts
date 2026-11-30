/**
 * A fake AI binding for the demo lane's gateway, with both of the paths
 * `agents` can take through it:
 *
 * - **`fetch`, AI Gateway's provider-native path.** The demo lane's path: the
 *   vendor's request passes through unchanged and the vendor answers. Every
 *   request is recorded; the default answer is a short Anthropic stream.
 * - **`run`, AI Gateway's catalog path (`env.AI.run`).** The demo lane must
 *   not use it. Like the real one on 2026-11-30, it refuses a Messages body
 *   with a `system` message that has no content, as pi-ai's mid-conversation
 *   effort messages have (decision 59).
 */

/** One request on the provider-native path, as the gateway received it. */
export type GatewayRequest = {
  /** The gateway id, from the path. */
  readonly gateway: string;
  /** The gateway's provider slug and the vendor's endpoint: `anthropic/v1/messages`. */
  readonly route: string;
  readonly headers: Record<string, string>;
  readonly body: Record<string, any>;
};

/** One call to `env.AI.run`. */
export type RunCall = { readonly model: string; readonly input: Record<string, any>; readonly options: Record<string, any> };

/** Tokens a call reports, as Anthropic's Messages stream does. */
export type GatewayUsage = { readonly input_tokens: number; readonly output_tokens: number };

/** A short streamed Anthropic answer, as AI Gateway relays it. */
export function anthropicStream(text: string, usage: GatewayUsage = { input_tokens: 10, output_tokens: 1 }): Response {
  const events: Array<[string, unknown]> = [
    ["message_start", { type: "message_start", message: { id: "msg_gw", type: "message", role: "assistant", content: [], model: "claude-sonnet-5-5", stop_reason: null, stop_sequence: null, usage: { input_tokens: usage.input_tokens, output_tokens: 1 } } }],
    ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }],
    ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } }],
    ["content_block_stop", { type: "content_block_stop", index: 0 }],
    ["message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: usage.output_tokens } }],
    ["message_stop", { type: "message_stop" }]
  ];
  const body = events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join("");
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

/** The first `system` message with no content in a Messages body, as AI Gateway's `/run` reports it; null if none. */
export function emptySystemMessage(input: Record<string, any>): string | null {
  const messages: unknown[] = Array.isArray(input.messages) ? input.messages : [];
  const index = messages.findIndex((message) => {
    const { role, content } = (message ?? {}) as { role?: unknown; content?: unknown };
    return role === "system" && (content === undefined || content === "" || (Array.isArray(content) && content.length === 0));
  });
  return index === -1 ? null : `messages.${index}: system content must contain at least one block`;
}

const NATIVE = /^https:\/\/workers-binding\.ai\/ai-gateway\/gateways\/([^/]+)\/(.+)$/;

/**
 * The fake binding. `answer` answers each provider-native request (default:
 * `anthropicStream("ok")`); `requests` and `runs` record what arrived.
 */
export function fakeGateway(options: {
  readonly answer?: (request: GatewayRequest) => Response | Promise<Response>;
  readonly requests?: GatewayRequest[];
  readonly runs?: RunCall[];
} = {}): Ai {
  return {
    async fetch(input: RequestInfo | URL, init?: RequestInit) {
      const request = new Request(input, init);
      const found = NATIVE.exec(request.url);
      if (!found) throw new Error(`The fake AI binding has no route for ${request.url}`);
      const recorded: GatewayRequest = {
        gateway: decodeURIComponent(found[1]!),
        route: found[2]!,
        headers: Object.fromEntries(request.headers),
        body: (await request.json()) as Record<string, any>
      };
      options.requests?.push(recorded);
      return options.answer ? options.answer(recorded) : anthropicStream("ok");
    },
    async run(model: string, input: Record<string, any>, runOptions: Record<string, any> = {}) {
      options.runs?.push({ model, input, options: runOptions });
      const refused = emptySystemMessage(input);
      if (refused) throw new Error(`Model execution failed (User Input Error): ${refused}`);
      return anthropicStream("ok");
    },
    aiGatewayLogId: undefined
  } as unknown as Ai;
}

import type { Api, Model, Provider, StreamOptions } from "@earendil-works/pi-ai";
import { anthropicProvider } from "@earendil-works/pi-ai/providers/anthropic";
import { googleProvider } from "@earendil-works/pi-ai/providers/google";
import { openaiProvider } from "@earendil-works/pi-ai/providers/openai";
import { ConfigError, readModelConfig, type ConfigEnv, type KeyProvider } from "./config.ts";
import { departure, ours, show, shown } from "./diagnostic.ts";

/**
 * The models the configuration names, as pi-ai's own vendor catalogs list
 * them: every lane's model is pi's, by pi's name. Plain functions with
 * explicit `.ts` imports, so `scripts/check-deployment.ts` can run them under
 * Node before a deploy: a catalog that renamed a model fails the deploy, not
 * every call after it.
 */

/** The setting that names each own key's model. */
export const OWN_KEY_SETTING: Readonly<Record<KeyProvider, string>> = {
  anthropic: "ANTHROPIC_MODEL_ID",
  openai: "OPENAI_MODEL_ID",
  google: "GEMINI_MODEL_ID"
};

/**
 * Google's documented value for a function call Gemini didn't make, which
 * has no thought signature of its own: the conversation started on the demo's
 * Claude, or on another vendor's key. pi-ai 1.6.1 sends such a call unsigned,
 * and Gemini 3 and later can refuse the whole request for it
 * (earendil-works/pi#12420, #10467).
 */
export const FOREIGN_CALL_SIGNATURE = "skip_thought_signature_validator";

/** A Generative Language request body with every unsigned function call in a model turn given `FOREIGN_CALL_SIGNATURE`. */
export function signForeignCalls(payload: unknown): unknown {
  const contents = (payload as { contents?: unknown } | null)?.contents;
  if (!Array.isArray(contents)) return payload;
  let changed = false;
  const signed = contents.map((content: unknown) => {
    const turn = content as { role?: unknown; parts?: unknown };
    if (turn?.role !== "model" || !Array.isArray(turn.parts)) return content;
    const parts = turn.parts.map((part: unknown) => {
      const each = part as { functionCall?: unknown; thoughtSignature?: unknown };
      if (!each?.functionCall || typeof each.thoughtSignature === "string") return part;
      changed = true;
      return { ...each, thoughtSignature: FOREIGN_CALL_SIGNATURE };
    });
    return { ...turn, parts };
  });
  return changed ? { ...(payload as object), contents: signed } : payload;
}

/** pi-ai's Google provider, with `signForeignCalls` after any `onPayload` the caller passed. */
function withForeignCallSignatures(provider: Provider): Provider {
  const signing = <T extends StreamOptions | undefined>(options: T): T => ({
    ...options,
    onPayload: async (payload: unknown, model: Model<Api>) => signForeignCalls((await options?.onPayload?.(payload, model)) ?? payload)
  }) as T;
  return {
    ...provider,
    stream: (model, context, options) => provider.stream(model, context, signing(options)),
    streamSimple: (model, context, options) => provider.streamSimple(model, context, signing(options))
  };
}

/** pi-ai's Anthropic, OpenAI and Google providers: straight to each vendor, with the person's key. */
export function nativeProviders(): readonly Provider[] {
  return [anthropicProvider(), openaiProvider(), withForeignCallSignatures(googleProvider())];
}

/**
 * The APIs `agents` can send to AI Gateway's provider-native path, which
 * passes the vendor's own request through unchanged (`GATEWAY_ENDPOINTS` in
 * `agents/models/pi-ai`). The demo model must speak one of them.
 */
const PASSTHROUGH_APIS: readonly string[] = ["anthropic-messages", "openai-completions", "openai-responses"];

/**
 * The demo model: the entry of pi-ai's own catalog that `DEMO_MODEL_ID`
 * names as `<provider>/<model id>`, with its limits, prices and compat
 * flags. The demo lane sends it through AI Gateway's provider-native path
 * (`gatewayDemoLane` in `src/model-router.ts`), so the vendor gets the
 * request the own-key lane would send. Builds metadata only; nothing is
 * called.
 */
export function demoCatalogModel(env: ConfigEnv): Model<Api> {
  const specifier = readModelConfig(env).demo.modelId;
  const slash = specifier.indexOf("/");
  const providers = nativeProviders();
  const provider = slash > 0 ? providers.find((each) => each.id === specifier.slice(0, slash)) : undefined;
  const model = provider?.getModels().find((candidate) => candidate.id === specifier.slice(slash + 1));
  if (!model) {
    throw new ConfigError(departure(ours("DEMO_MODEL_ID"), shown`<provider>/<model id>, a model in pi-ai's ${show.list(providers.map((each) => show.name(each.id)), "or")} catalog`, show.value(specifier)));
  }
  if (!PASSTHROUGH_APIS.includes(model.api)) {
    throw new ConfigError(departure(ours("DEMO_MODEL_ID"), shown`a model speaking ${show.list(PASSTHROUGH_APIS.map((api) => show.name(api)), "or")}, which AI Gateway passes through`, show.value(model.api)));
  }
  if (!model.cost || model.cost.input <= 0 || model.cost.output <= 0) {
    throw new ConfigError(departure(ours("DEMO_MODEL_ID"), ours("a model with a known price in pi-ai's catalog"), show.value(specifier), ours("Without one, the demo's caps couldn't be enforced")));
  }
  return model;
}

/**
 * Every problem with the models the configuration names, each a sentence
 * naming its setting; empty when every one resolves. Settings that don't
 * parse are `deploymentProblems`'s to report.
 */
export function modelCatalogProblems(env: ConfigEnv): string[] {
  const config = readModelConfig(env);
  const problems: string[] = [];
  try {
    demoCatalogModel(env);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    problems.push(error.message);
  }
  const providers = nativeProviders();
  for (const [provider, id] of Object.entries(config.ownKey) as Array<[KeyProvider, string]>) {
    const listed = providers.find((each) => each.id === provider)?.getModels().some((model) => model.id === id) ?? false;
    if (!listed) problems.push(new ConfigError(departure(show.name(OWN_KEY_SETTING[provider]), shown`a model in pi-ai's ${show.name(provider)} catalog`, show.value(id))).message);
  }
  return problems;
}

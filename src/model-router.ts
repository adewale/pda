import {
  createAssistantMessageEventStream,
  lazyStream,
  type Api,
  type AssistantMessage,
  type AssistantMessageEvent,
  type AssistantMessageEventStream,
  type Model,
  type Models,
  type Provider,
  type SimpleStreamOptions,
  type StreamOptions,
  type TranscriptContext
} from "@earendil-works/pi-ai";
import { createModels, createProvider } from "@earendil-works/pi-ai/models";
import { isContextOverflow } from "@earendil-works/pi-ai/utils/overflow";
import { isRetryableAssistantError } from "@earendil-works/pi-ai/utils/retry";
import { createAI } from "agents/models/pi-ai";
import { budgetDomain, maySignIn, onDemo, type ListEnv } from "./allowlist";
import { budgetWindow } from "./compaction";
import { nextUtcMidnight, utcDay, type BudgetCall, type Ledger, type SharedBudget } from "./budget";
import { ConfigError, readModelConfig, readDemoCaps, type ConfigEnv, type KeyProvider } from "./config";
import { demoCatalogModel, nativeProviders, OWN_KEY_SETTING } from "./model-catalog";

export { demoCatalogModel, FOREIGN_CALL_SIGNATURE, nativeProviders, signForeignCalls } from "./model-catalog";
import {
  ANTHROPIC_WORKSPACE_HEADER,
  isKeyRefused,
  NO_AMBIENT_AUTH,
  PROVIDER_LABEL,
  redactKeys,
  SealedCredentialStore,
  type KeyInfo,
  type KeyVersion,
  type ModelKeys
} from "./model-keys";
import type { Identity } from "./session";
import { departure, ours, show, shown } from "./diagnostic";
import { describeModelError } from "./model-errors";

/**
 * Which model lane a person's agent uses, decided before every model call:
 *
 * 1. Their own key, if they have one: it always wins. Calls go straight to
 *    the provider through pi-ai's own provider, never through the operator's
 *    gateway, so a request that lost its key can never be billed to the
 *    operator.
 * 2. A key the provider refused stops model calls until it is replaced.
 *    It never falls back to the demo.
 * 3. The demo, for owners and people on `DEMO_ALLOWLIST`, while today's
 *    spend is under both the per-person and the per-domain cap: the AI
 *    binding, through the `DEMO_GATEWAY_ID` gateway, on Unified Billing.
 * 4. Otherwise "needs a key": no model calls at all.
 *
 * Before any of these: the identity the agent stored must still be allowed
 * to sign in under the deployment's lists as they are now (`maySignIn`).
 * Someone taken off them gets no model calls at all, not even on their own
 * key, so their agent's background turns stop with their sign-in.
 *
 * Pi sees one model, `personal-agent/model`, whose provider asks for the lane
 * at each request. So the check covers every model call: the person's own
 * turns, background turns (Company messages), and each tool round.
 */

export type Refusal = "no_key" | "key_invalid" | "user_cap" | "domain_cap" | "signed_out";

/** What `/api/entitlement` returns and Settings shows. Never the key. */
export type Entitlement = {
  readonly lane: "own_key" | "demo" | "none";
  readonly reason: Refusal | null;
  readonly key: KeyInfo | null;
  /** Today's demo spend, for people on the demo; null for everyone else. */
  readonly demo: {
    readonly spentUsd: number;
    readonly capUsd: number;
    readonly domainCapped: boolean;
    /**
     * The Google Workspace domain whose shared daily budget this person
     * spends, or null for the one budget everyone on a personal Google
     * account or a GitHub account shares (`personal`).
     */
    readonly domain: string | null;
    readonly resetsAt: number;
  } | null;
  /** The model this lane would call. */
  readonly model: { readonly provider: string; readonly id: string; readonly name: string } | null;
};

/** The person this agent belongs to, as the Worker last verified them. */
export type Profile = Pick<Identity, "provider" | "sub" | "email" | "domain">;

/** The demo's gateway metadata: who spent, for the gateway's spend rules (at most 5 scalar entries). */
export type DemoRoute = { readonly u: string; readonly d: string };

/** A provider and one of its models. */
export type LaneModel = { readonly provider: Provider; readonly model: Model<Api> };

/** Where the router sends one call. */
type Lane =
  | { readonly kind: "own_key"; readonly provider: KeyProvider; readonly version: KeyVersion; readonly models: Models; readonly model: Model<Api> }
  | { readonly kind: "demo"; readonly models: Models; readonly model: Model<Api>; readonly domain: string };

export type AccessOptions = {
  readonly env: ConfigEnv;
  readonly keys: ModelKeys;
  readonly ledger: Ledger;
  /** The person's recorded identity, or null before the Worker has sent it. */
  readonly profile: () => Profile | null;
  /**
   * The deployment's lists (`OWNERS`, `SIGNIN_ALLOWLIST`, `DEMO_ALLOWLIST`,
   * `SIGNUP`), read at every decision, never cached.
   */
  readonly lists: () => ListEnv;
  /** Gateway metadata `u`: a hash naming this agent, never the person. */
  readonly agent: string;
  readonly domainBudget: (domain: string) => SharedBudget;
  /** Arm durable retry before attempting a shared settlement. Startup also flushes the outbox. */
  readonly onSettlementPending?: () => Promise<void>;
  /** The demo lane's provider and model. Tests replace it with pi-ai's faux provider. */
  readonly demoLane: (route: DemoRoute) => LaneModel;
  /** pi-ai's own providers for people's keys. Never the AI binding. */
  readonly ownKeyProviders: () => readonly Provider[];
  /** A call was refused; show the person why. */
  readonly onRefused: (entitlement: Entitlement) => Promise<void>;
  /** The provider refused the person's key. */
  readonly onKeyRefused: (provider: KeyProvider) => Promise<void>;
  readonly now?: () => number;
  /** Each call, once it ended or was refused, for the turn's wide event (src/agent-log.ts). Never its content. */
  readonly onCall?: (call: ModelCall) => void;
};

/** One model call as the turn's event counts it: the lane, usage, cost, latency and how it ended. */
export type ModelCall = {
  readonly lane: Entitlement["lane"];
  readonly refused: Refusal | null;
  readonly provider: string | null;
  readonly model: string | null;
  /** The demo's budget: the Workspace domain, or `personal`; null off the demo. */
  readonly budgetPool: string | null;
  /** Today's demo spend before this call, in USD; null off the demo. */
  readonly demoSpentUsd: number | null;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  readonly costUsd: number;
  readonly latencyMs: number;
  readonly stopReason: string | null;
  /** A short code for a call that failed: `http_429`, `key_refused`, `context_too_long`, `aborted`, `error`. */
  readonly errorCode: string | null;
};

/** A short code for how a model call failed, from pi's stop reason and error text (never the text itself). */
export function modelErrorCode(message: Pick<AssistantMessage, "stopReason" | "errorMessage">): string | null {
  if (message.stopReason === "aborted") return "aborted";
  if (message.stopReason !== "error") return null;
  const text = message.errorMessage ?? "";
  if (isKeyRefused(text) || /refused your key/.test(text)) return "key_refused";
  if (/prompt is too long|context.{0,20}(length|window)|too many tokens|input token count.*exceeds|maximum number of tokens/i.test(text)) return "context_too_long";
  if (/timed? ?out|timeout/i.test(text)) return "timeout";
  const status = /\b([45]\d\d)\b/.exec(text)?.[1];
  return status ? `http_${status}` : "error";
}

/**
 * A failed call's error text in words (decision 60), as pi will store it and
 * the page will show it. pi reads the same text after the router returns it,
 * to decide whether to retry and whether the context overflowed, so the new
 * text must leave both readings as they were, except where the description
 * says a retry is expected to help (a Google per-minute quota, whose own
 * words read as a lasting limit). Otherwise the vendor's text stays.
 */
export function modelErrorText(message: AssistantMessage, vendor: string): AssistantMessage {
  if (message.stopReason !== "error" || !message.errorMessage) return message;
  const described = describeModelError(message.errorMessage, vendor);
  if (described.text === message.errorMessage) return message;
  const next: AssistantMessage = { ...message, errorMessage: redactKeys(described.text) };
  const retry = described.retryable ?? isRetryableAssistantError(message);
  if (isRetryableAssistantError(next) !== retry || isContextOverflow(next) !== isContextOverflow(message)) return message;
  return next;
}

/**
 * The production demo lane: pi-ai's own entry for the demo model, sent by the
 * AI binding through the demo gateway, tagged with who spent. `agents` sends
 * a model object from a vendor's catalog to AI Gateway's provider-native
 * path, which passes the vendor's request through as pi-ai built it; a name
 * from AI Gateway's own catalog would go through `env.AI.run`, which refuses
 * pi-ai's mid-conversation effort messages (decision 59). The provider takes
 * the model's own provider id, so the lane's `Models` finds it.
 */
export function gatewayDemoLane(env: Env, route: DemoRoute): LaneModel {
  const config = readModelConfig(env);
  const ai = createAI({ binding: env.AI, id: config.demo.gatewayId, metadata: { u: route.u, d: route.d } });
  const model = ai(demoCatalogModel(env)) as Model<Api>;
  const provider = createProvider({
    id: model.provider,
    name: `${model.provider} through AI Gateway`,
    auth: { apiKey: { name: "AI Gateway (the gateway holds the key)", resolve: async () => ({ auth: {} }) } },
    models: [model],
    api: { stream: ai.stream, streamSimple: ai.streamSimple }
  });
  return { provider, model };
}


/** A text explaining a refusal: the model error pi records, and the notice the person sees. */
export function refusalText(entitlement: Entitlement): string {
  const key = entitlement.key ? PROVIDER_LABEL[entitlement.key.provider] : "";
  switch (entitlement.reason) {
    case "key_invalid":
      return `Model calls are stopped: ${key} refused your key. Add a working key in Settings.`;
    case "user_cap":
      return "Model calls are paused: you've used today's demo allowance. It resets at midnight UTC, or add your own key in Settings.";
    case "domain_cap":
      return entitlement.demo?.domain
        ? `Model calls are paused: your organisation (${entitlement.demo.domain}) has used today's demo allowance. It resets at midnight UTC, or add your own key in Settings.`
        : "Model calls are paused: today's shared demo allowance for personal accounts is used up. It resets at midnight UTC, or add your own key in Settings.";
    case "signed_out":
      return "Model calls are off: this account can no longer sign in to this deployment.";
    default:
      return "Model calls are off: this agent has no model key. Add your own in Settings.";
  }
}

/** Thrown inside a lazy stream: pi records it as the response's error and doesn't retry it. */
class ModelRefused extends Error {
  override name = "ModelRefused";
}

export class ModelAccess {
  readonly #options: AccessOptions;
  #ownKeyModels: Models | undefined;
  #settlements: Promise<void> | undefined;

  constructor(options: AccessOptions) {
    this.#options = options;
  }

  #now(): number {
    return (this.#options.now ?? Date.now)();
  }

  #models(version?: KeyVersion): Models {
    if (version) return this.#newModels(version);
    if (!this.#ownKeyModels) {
      this.#ownKeyModels = this.#newModels();
    }
    return this.#ownKeyModels;
  }

  #newModels(version?: KeyVersion): Models {
    const models = createModels({
      credentials: new SealedCredentialStore(this.#options.keys, version),
      authContext: NO_AMBIENT_AUTH
    });
    for (const provider of this.#options.ownKeyProviders()) models.setProvider(provider);
    return models;
  }

  /**
   * The context window of the model the next call would most likely use:
   * the person's key's model, else the demo's. Read without deciding the
   * lane (that needs the domain's budget); undefined if it can't be told.
   */
  contextWindow(): number | undefined {
    try {
      const key = this.#options.keys.info();
      if (key?.status === "valid") return this.#ownKeyModel(key.provider, key.workspace).contextWindow;
      return demoCatalogModel(this.#options.env).contextWindow;
    } catch {
      return undefined;
    }
  }

  #ownKeyModel(provider: KeyProvider, workspace: string | null): Model<Api> {
    const id = readModelConfig(this.#options.env).ownKey[provider];
    const model = this.#models().getModel(provider, id);
    if (!model) {
      throw new ConfigError(departure(show.name(OWN_KEY_SETTING[provider]), shown`a model in pi-ai's ${show.name(PROVIDER_LABEL[provider])} catalog`, show.value(id)));
    }
    // A key that belongs to a whole Anthropic organisation names its workspace on every request.
    return provider === "anthropic" && workspace ? { ...model, headers: { ...model.headers, [ANTHROPIC_WORKSPACE_HEADER]: workspace } } : model;
  }

  /** The lane now, and what Settings shows. */
  async decide(options: { forQueue?: boolean } = {}): Promise<{ entitlement: Entitlement; lane: Lane | null }> {
    const { env, keys, ledger } = this.#options;
    const now = this.#now();
    const selected = keys.current();
    const key = selected?.info ?? null;
    const profile = this.#options.profile();
    const lists = this.#options.lists();
    // Nobody's agent calls a model for someone who can't sign in now; an agent that was never told who it belongs to fails closed.
    const allowed = profile !== null && maySignIn(profile, lists);
    const eligible = allowed && onDemo(profile, lists);
    let demo: Entitlement["demo"] = null;
    let domain = "";
    if (eligible) {
      const caps = readDemoCaps(env);
      const day = utcDay(now);
      domain = budgetDomain(profile);
      const spentUsd = options.forQueue ? ledger.charged(day) : ledger.spent(day);
      const shared = this.#options.domainBudget(domain);
      const domainSpent = options.forQueue ? await shared.charged(day) : await shared.spent(day);
      demo = {
        spentUsd,
        capUsd: caps.perUserUsd,
        domainCapped: domainSpent >= caps.perDomainUsd,
        domain: domain === "personal" ? null : domain,
        resetsAt: nextUtcMidnight(now)
      };
    }
    const result = (
      lane: Entitlement["lane"],
      reason: Refusal | null,
      model: Model<Api> | null,
      route: Lane | null
    ): { entitlement: Entitlement; lane: Lane | null } => ({
      entitlement: {
        lane,
        reason,
        key,
        demo,
        model: model ? { provider: model.provider, id: model.id, name: model.name ?? model.id } : null
      },
      lane: route
    });

    if (!allowed) return result("none", "signed_out", null, null);
    if (selected && key?.status === "valid") {
      const model = this.#ownKeyModel(key.provider, key.workspace);
      return result("own_key", null, model, { kind: "own_key", provider: key.provider, version: selected.version, models: this.#models(selected.version), model });
    }
    if (key?.status === "invalid") return result("none", "key_invalid", null, null);
    if (demo && profile) {
      if (demo.spentUsd >= demo.capUsd) return result("none", "user_cap", null, null);
      if (demo.domainCapped) return result("none", "domain_cap", null, null);
      demoCatalogModel(env);
      const { provider, model } = this.#options.demoLane({ u: this.#options.agent, d: domain });
      const models = createModels({ authContext: NO_AMBIENT_AUTH });
      models.setProvider(provider);
      return result("demo", null, model, { kind: "demo", models, model, domain });
    }
    return result("none", "no_key", null, null);
  }

  async entitlement(): Promise<Entitlement> {
    return (await this.decide()).entitlement;
  }

  hasPendingSettlements(): boolean {
    return this.#options.ledger.pending().length > 0;
  }

  /** Durable outbox: an applied settlement whose RPC reply was lost is safe to send again. */
  flushSettlements(): Promise<void> {
    if (this.#settlements) return this.#settlements;
    this.#settlements = (async () => {
      for (;;) {
        const pending = this.#options.ledger.pending();
        if (pending.length === 0) return;
        for (const call of pending) {
          await this.#options.domainBudget(call.domain).settle(call.id, call.day, call.costUsd);
          this.#options.ledger.acknowledged(call.id);
        }
      }
    })().finally(() => { this.#settlements = undefined; });
    return this.#settlements;
  }

  /** One model call: decide, refuse before calling if need be, then meter what it cost. */
  route(
    outer: Model<Api>,
    call: (models: Models, model: Model<Api>) => AssistantMessageEventStream
  ): AssistantMessageEventStream {
    return lazyStream(outer, async () => {
      // The wall clock, not `now` (tests fix that to one instant).
      const started = Date.now();
      const { entitlement, lane } = await this.decide();
      if (!lane) {
        this.#record(entitlement, null, started, null, "refused");
        await this.#options.onRefused(entitlement);
        throw new ModelRefused(refusalText(entitlement));
      }
      let admission: BudgetCall | undefined;
      if (lane.kind === "demo") {
        // Known old settlements must be delivered before admitting new shared liabilities.
        await this.flushSettlements();
        const caps = readDemoCaps(this.#options.env);
        const local = this.#options.ledger.begin(utcDay(this.#now()), lane.domain, caps.perUserUsd);
        if (!local) {
          const refused: Entitlement = { ...entitlement, lane: "none", reason: "user_cap", model: null };
          this.#record(refused, null, started, null, "refused");
          await this.#options.onRefused(refused);
          throw new ModelRefused(refusalText(refused));
        }
        // If this RPC loses its reply, leave the local hold intact and do not call the vendor.
        const shared = await this.#options.domainBudget(lane.domain).reserve(local.id, local.day, local.reservedUsd, caps.perDomainUsd);
        if (!shared.accepted) {
          this.#options.ledger.denied(local);
          const refused: Entitlement = { ...entitlement, lane: "none", reason: "domain_cap", model: null, demo: entitlement.demo ? { ...entitlement.demo, domainCapped: true } : null };
          this.#record(refused, null, started, null, "refused");
          await this.#options.onRefused(refused);
          throw new ModelRefused(refusalText(refused));
        }
        admission = this.#options.ledger.reserve(local, shared.reservedUsd);
      }
      return this.#meter(lane, call(lane.models, lane.model), entitlement, started, admission);
    });
  }

  /** Tell `onCall` how a call went; a failure to record is never the call's. */
  #record(entitlement: Entitlement, lane: Lane | null, started: number, message: AssistantMessage | null, errorCode: string | null): void {
    if (!this.#options.onCall) return;
    try {
      const usage = message?.usage;
      this.#options.onCall({
        lane: entitlement.lane,
        refused: entitlement.reason,
        provider: lane ? lane.model.provider : null,
        model: lane ? lane.model.id : null,
        budgetPool: lane?.kind === "demo" ? lane.domain : null,
        demoSpentUsd: entitlement.demo ? entitlement.demo.spentUsd : null,
        inputTokens: usage?.input ?? 0,
        outputTokens: usage?.output ?? 0,
        cacheReadTokens: usage?.cacheRead ?? 0,
        cacheWriteTokens: usage?.cacheWrite ?? 0,
        costUsd: usage?.cost?.total ?? 0,
        latencyMs: Math.max(0, Date.now() - started),
        stopReason: message?.stopReason ?? null,
        errorCode: errorCode ?? (message ? modelErrorCode(message) : null)
      });
    } catch {
      // The log is a view of the call, never part of it.
    }
  }

  /** Forward the call's events, then record a demo call's cost, or a refused key. */
  #meter(lane: Lane, inner: AssistantMessageEventStream, entitlement: Entitlement, started: number, admission?: BudgetCall): AssistantMessageEventStream {
    const out = createAssistantMessageEventStream();
    void (async () => {
      let final: AssistantMessage | undefined;
      let terminal: AssistantMessageEvent | undefined;
      for await (const event of inner) {
        let forwarded: AssistantMessageEvent = event;
        if (event.type === "done") final = event.message;
        if (event.type === "error") {
          final = event.error;
          forwarded = { ...event, error: await this.#failed(lane, event.error) };
        }
        // A done/error event resolves stream.result() immediately. Hold it until
        // local accounting is durable, so the next tool/model call sees its cost.
        if (event.type === "done" || event.type === "error") terminal = forwarded;
        else out.push(forwarded);
      }
      const message = final ?? (await inner.result());
      if (lane.kind === "demo" && admission) {
        const cost = message.usage?.cost?.total;
        // Several SDK/provider failures fabricate an all-zero usage object when
        // no usage arrived. Zero therefore does not prove an operator-paid call
        // was free; retain its hold until authoritative usage is available.
        const known = typeof cost === "number" && Number.isFinite(cost) && cost > 0;
        const rejectedForContext = message.stopReason === "error" && modelErrorCode(message) === "context_too_long" &&
          message.content.length === 0 && (message.usage?.output ?? 0) === 0;
        if (known || rejectedForContext) {
          // The day was fixed at admission. Midnight while streaming cannot move the charge.
          // Positive reported usage is accounted even on an error/abort. A clean
          // context rejection with no generated output can retry after compaction.
          this.#options.ledger.complete(admission, known ? cost : 0);
        }
        if (this.hasPendingSettlements()) {
          // Persist retry intent before the RPC; neither scheduling nor transport failure
          // discards the successful model answer or the already durable outbox.
          await this.#options.onSettlementPending?.().catch(() => undefined);
          await this.flushSettlements().catch(() => undefined);
        }
      }
      const ended = message.stopReason === "error" ? await this.#failed(lane, message) : message;
      this.#record(entitlement, lane, started, ended, null);
      if (terminal) out.push(terminal);
      out.end(ended);
    })().catch((error: unknown) => {
      // Never leave pi waiting on a stream that can't finish; the turn's event says it failed.
      this.#record(entitlement, lane, started, null, `metering_${error instanceof Error ? error.name : "error"}`.slice(0, 64));
      out.end({
        role: "assistant", content: [], api: lane.model.api, provider: lane.model.provider, model: lane.model.id,
        usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
        stopReason: "error", errorMessage: lane.kind === "demo" ? "The model stream ended without a recorded outcome. Its demo allowance remains reserved." : "The model stream ended without a recorded outcome.", timestamp: Date.now()
      });
    });
    return out;
  }

  /** A failed call's message: an own key's refusal handled first, then the error in words. */
  async #failed(lane: Lane, message: AssistantMessage): Promise<AssistantMessage> {
    const checked = lane.kind === "own_key" ? await this.#keyError(lane, message) : message;
    const vendor = lane.model.provider in PROVIDER_LABEL ? PROVIDER_LABEL[lane.model.provider as KeyProvider] : lane.model.provider;
    return modelErrorText(checked, vendor);
  }

  /** An own-key call's error: keys redacted from the message; a 401 marks the key invalid. */
  async #keyError(lane: Extract<Lane, { kind: "own_key" }>, message: AssistantMessage): Promise<AssistantMessage> {
    if (message.stopReason === "error" && isKeyRefused(message.errorMessage) && this.#options.keys.markInvalid(lane.version)) {
      await this.#options.onKeyRefused(lane.provider);
    }
    if (isKeyRefused(message.errorMessage)) {
      const explanation = this.#options.keys.isCurrent(lane.version)
        ? "Model calls are stopped until you add a working key in Settings."
        : "This call used an earlier key. Your current key has not been changed.";
      return { ...message, errorMessage: `${PROVIDER_LABEL[lane.provider]} refused your key. ${explanation}` };
    }
    return message.errorMessage === undefined ? message : { ...message, errorMessage: redactKeys(message.errorMessage) };
  }
}

/** The one model pi sees; the router picks the real one per call. */
export const ROUTER_MODEL = { provider: "personal-agent", id: "model" } as const;

/**
 * A pi-ai provider whose only model asks `access` for a lane at every call.
 * `metadata` lends it limits. Its context window is the compaction budget,
 * or the lane model's own window when that is smaller (`compaction.ts`):
 * pi-durable reads it before every request to decide when to summarise.
 */
export function routerProvider(access: ModelAccess, metadata: Model<Api>, deadline: () => Deadline = () => RESPONSE_DEADLINE): Provider {
  const base: Model<Api> = {
    ...metadata,
    id: ROUTER_MODEL.id,
    name: "Personal agent model",
    provider: ROUTER_MODEL.provider,
    api: "personal-agent-router" as Api,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  };
  const model = (): Model<Api> => ({ ...base, contextWindow: budgetWindow(access.contextWindow() ?? metadata.contextWindow) });
  return {
    id: ROUTER_MODEL.provider,
    name: "Personal agent",
    auth: { apiKey: { name: "Personal agent (no key of its own)", resolve: async () => ({ auth: {} }) } },
    getModels: () => [model()],
    stream: (_model, context: TranscriptContext, options?: StreamOptions) =>
      access.route(model(), (models, target) =>
        withResponseDeadline(target, options?.signal, deadline(), (signal) => models.stream(target, context, { ...strip(options), signal }))
      ),
    streamSimple: (_model, context: TranscriptContext, options?: SimpleStreamOptions) =>
      access.route(model(), (models, target) =>
        withResponseDeadline(target, options?.signal, deadline(), (signal) => models.streamSimple(target, context, { ...strip(options), signal }))
      )
  };
}

/** A whole, positive number of milliseconds: what a timer can wait. `NaN` or 0 would time out every call at once. */
declare const DEADLINE: unique symbol;
export type Deadline = number & { readonly [DEADLINE]: true };

/** The only way to make a `Deadline`. */
export function responseDeadline(ms: number): Deadline {
  if (!Number.isSafeInteger(ms) || ms < 1) throw new Error(`A response deadline is a whole, positive number of milliseconds, not ${ms}`);
  return ms as Deadline;
}

/**
 * How long a model call waits for the vendor's response to begin. Every lane
 * streams, so a vendor sends its response's headers, and pi-ai its `start`
 * event, before the model has written anything, whatever the context's size
 * or thinking. Without a deadline, a request that never gets a response holds
 * its turn until the object restarts (adewale/pda#86): the vendors' SDKs wait
 * ten minutes before the response, Google's SDK and the gateway lane for
 * ever. After the response begins, a stalled stream is the lane's to bound.
 */
export const RESPONSE_DEADLINE = responseDeadline(120_000);

const NO_USAGE = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };

/**
 * Where a call is: `waiting` for its response, with the deadline's timer
 * armed; `streaming` once the first event arrived, with no timer; `settled`
 * once the stream has ended. Each moves only forward, and only `settle` ends
 * the stream, so it ends once, and the timer can't outlive the wait.
 */
type Phase = { readonly kind: "waiting"; readonly timer: ReturnType<typeof setTimeout> } | { readonly kind: "streaming" } | { readonly kind: "settled" };

/**
 * `make`'s stream, ended as a failed attempt if no event arrives within
 * `deadline`: the request is aborted and the failure says it timed out,
 * which pi retries after its backoff, as for a vendor's 503. The stream ends
 * at the deadline even if the request ignores the abort. A stop pi asked for
 * (`outer`) stays an abort, and a response that has begun is never cut.
 */
export function withResponseDeadline(
  model: Model<Api>,
  outer: AbortSignal | undefined,
  deadline: Deadline,
  make: (signal: AbortSignal) => AssistantMessageEventStream
): AssistantMessageEventStream {
  const expiry = new AbortController();
  const signal = outer ? AbortSignal.any([outer, expiry.signal]) : expiry.signal;
  const out = createAssistantMessageEventStream();
  const failure = (stopReason: "error" | "aborted", errorMessage: string): AssistantMessage => ({
    role: "assistant", content: [], api: model.api, provider: model.provider, model: model.id, usage: NO_USAGE, stopReason, errorMessage, timestamp: Date.now()
  });
  const leave = () => { if (phase.kind === "waiting") clearTimeout(phase.timer); };
  /** End the stream, once: with `terminal` first when there is one. */
  const settle = (message: AssistantMessage, terminal?: AssistantMessageEvent) => {
    if (phase.kind === "settled") return;
    leave();
    phase = { kind: "settled" };
    if (terminal) out.push(terminal);
    out.end(message);
  };
  let phase: Phase = {
    kind: "waiting",
    timer: setTimeout(() => {
      if (phase.kind !== "waiting" || outer?.aborted) return;
      expiry.abort();
      const seconds = Math.round(deadline / 1000);
      const failed = failure("error", `No answer began within ${seconds} second${seconds === 1 ? "" : "s"}, so the request timed out.`);
      settle(failed, { type: "error", reason: "error", error: failed });
    }, deadline)
  };
  let inner: AssistantMessageEventStream;
  try {
    inner = make(signal);
  } catch (error) {
    leave();
    throw error;
  }
  void (async () => {
    // Read through `now()`: the deadline's timer may settle the stream between events.
    const now = (): Phase => phase;
    for await (const event of inner) {
      if (now().kind === "settled") continue;
      if (now().kind === "waiting") {
        leave();
        phase = { kind: "streaming" };
      }
      if (event.type === "done") settle(event.message, event);
      else if (event.type === "error") settle(event.error, event);
      else out.push(event);
    }
    settle(await inner.result());
  })().catch((error: unknown) => {
    // pi-ai's streams end with an event rather than throw; a stream that throws still ends this one.
    settle(failure(outer?.aborted ? "aborted" : "error", error instanceof Error ? error.message : String(error)));
  });
  return out;
}

/** The router's own resolved auth is empty; the inner `Models` resolves the lane's. */
function strip<T extends { apiKey?: string; headers?: Record<string, string | null> } | undefined>(options: T): T {
  if (!options) return options;
  const { apiKey: _apiKey, ...rest } = options;
  return rest as T;
}

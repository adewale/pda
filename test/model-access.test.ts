/**
 * Who pays for model calls: a person's own key (sealed in their agent, sent
 * straight to the vendor), the operator's demo lane (capped per person and per
 * Workspace domain, before each call), or nobody. The vendors are the fakes
 * in `fake-models.ts`; the demo lane is pi-ai's faux provider, counted.
 */
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { Entitlement } from "../src/model-router";
import { demoCatalogModel, gatewayDemoLane, modelErrorCode, nativeProviders, refusalText, responseDeadline, withResponseDeadline } from "../src/model-router";
import { BASE_DELAY_MS } from "../src/retry-policy";
import { isRetryableAssistantError } from "@earendil-works/pi-ai/utils/retry";
import { calculateCost, createAssistantMessageEventStream, type Api, type AssistantMessage, type Model } from "@earendil-works/pi-ai";
import { createModels } from "@earendil-works/pi-ai/models";
import { message } from "../src/log";
import { KEY_PROVIDERS, type KeyProvider } from "../src/config";
import { isKeyRefused, keyContext, keyFormatProblem, NO_AMBIENT_AUTH, redactKeys, workspaceProblem } from "../src/model-keys";
import { Sealer } from "../src/poppy/store";
import { agentNameFor, type Identity } from "../src/session";
import { keyState, SILENT_HOLD_MS } from "./fake-models";
import { anthropicStream, fakeGateway, type GatewayRequest, type RunCall } from "./fake-gateway";
import { chat, connect, fetchWorker, ORIGIN, sessionCookie, until } from "./agent-helpers";
import type { PersonalAgent } from "./worker";

const testEnv = env as Env;

function someone(domain: string, provider: Identity["provider"] = "google"): Identity {
  const sub = `${provider === "github" ? Math.floor(Math.random() * 1e9) + 1e9 : `m${crypto.randomUUID()}`}`;
  return { provider, sub, email: `${sub}@${domain}`, domain };
}

async function stubFor(identity: Identity) {
  return testEnv.PersonalAgent.getByName(await agentNameFor(identity)) as unknown as DurableObjectStub<PersonalAgent>;
}

async function api(identity: Identity, path: string, init: RequestInit = {}, overrides: Partial<Env> = {}) {
  const headers = new Headers(init.headers);
  headers.set("Cookie", await sessionCookie(identity));
  if (!headers.has("Origin")) headers.set("Origin", ORIGIN);
  return fetchWorker(new Request(`${ORIGIN}${path}`, { ...init, headers }), overrides);
}

async function entitlement(identity: Identity): Promise<Entitlement> {
  const response = await api(identity, "/api/entitlement");
  expect(response.status).toBe(200);
  return response.json();
}

async function saveKey(identity: Identity, provider: string, key: string, workspace?: unknown) {
  return api(identity, "/api/model-key", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider, key, ...(workspace === undefined ? {} : { workspace }) })
  });
}

/** Send a message and wait for pi to finish with it, answered or not. */
async function send(connection: Awaited<ReturnType<typeof connect>>, text: string) {
  const { socket, client } = connection;
  const before = client.frames.length;
  socket.send(JSON.stringify({ type: "submit", id: crypto.randomUUID(), input: text }));
  await client.until(() => client.frames.length > before && !client.view().running && client.texts().some((t) => t === `user: ${text}`));
  await client.until(() => !client.view().running);
}

const ANTHROPIC_KEY = () => `sk-ant-test-good-${crypto.randomUUID()}`;

describe("own keys: the key never leaves the agent", () => {
  it("is never in a response, a frame, the transcript, the Activity log, storage in the clear, or a log", async () => {
    const identity = someone("nokey.example");
    const key = ANTHROPIC_KEY();
    const stub = await stubFor(identity);
    const mark = await stub.poppyLogMark();

    const saved = await saveKey(identity, "anthropic", key);
    expect(saved.status).toBe(200);
    const savedText = await saved.text();
    expect(savedText).not.toContain(key);
    expect(JSON.parse(savedText)).toMatchObject({ lane: "own_key", reason: null, key: { provider: "anthropic", status: "valid", source: "pasted" } });

    const connection = await connect(identity);
    await chat(connection.socket, connection.client, "hello with a key", "fake Anthropic (claude-sonnet-5-5) answers: hello with a key");
    connection.socket.send(JSON.stringify({ type: "poppy.context", locale: "en-GB", time_zone: "Europe/London" }));
    await connection.client.until(() => connection.client.frames.some((frame) => frame.type === "poppy.activity"));

    const entitled = await api(identity, "/api/entitlement");
    expect(await entitled.text()).not.toContain(key);
    expect(JSON.stringify(connection.client.frames)).not.toContain(key);
    const storage = await stub.poppyDumpStorage();
    expect(storage).not.toContain(key);
    expect(storage).toContain('"sealed":"v1.');
    expect((await stub.poppyLogsSince(mark)).join("\n")).not.toContain(key);
    expect(await stub.demoCallCount()).toBe(0);
    connection.socket.close();
  });

  it("checks a key with the vendor before sealing it, and refuses one the vendor refuses", async () => {
    const identity = someone("nokey.example");
    const refused = await saveKey(identity, "anthropic", "sk-ant-test-bad-0123456789abcdef");
    expect(refused.status).toBe(400);
    const body = await refused.text();
    expect(body).toContain("Anthropic refused that key.");
    expect(body).not.toContain("sk-ant-test-bad");
    expect((await entitlement(identity)).key).toBeNull();

    const malformed = await saveKey(identity, "anthropic", "sk-openai-shaped-0123456789");
    expect(malformed.status).toBe(400);
    expect(await malformed.text()).toContain("start with sk-ant-");
  });

  it("quotes the vendor's own reason when it answers a key check with something other than a refusal, with the key redacted", async () => {
    const identity = someone("nokey.example");
    const key = "sk-ant-test-broke-0123456789abcdef";
    const answer = await saveKey(identity, "anthropic", key);
    expect(answer.status).toBe(400);
    const body = await answer.text();
    expect(JSON.parse(body).error).toBe("Anthropic answered HTTP 400 (\"invalid_request_error: Your credit balance is too low to access the Anthropic API (key [key]).\"); the key wasn't saved.");
    expect(body).not.toContain("Try again");
    expect(body).not.toContain("sk-ant-test-broke");
    expect((await entitlement(identity)).key).toBeNull();
  });

  it("takes an Anthropic workspace ID for an organization-wide key, and sends it on the check and every model call", async () => {
    const identity = someone("nokey.example");
    const key = `sk-ant-test-unscoped-workspace_wrkspc_01TestWorkspace-${crypto.randomUUID()}`;

    const without = await saveKey(identity, "anthropic", key);
    expect(without.status).toBe(400);
    const said = await without.text();
    expect(said).toContain("must include the anthropic-workspace-id header");
    expect(said).toContain("Add the key's workspace ID from the Anthropic Console, or use a key created inside a workspace.");
    expect((await entitlement(identity)).key).toBeNull();

    expect((await saveKey(identity, "anthropic", key, "wrkspc 01")).status).toBe(400);
    expect(await (await saveKey(identity, "openai", "sk-test-good-0123456789abcdef", "wrkspc_01")).text()).toContain("Only Anthropic keys take a workspace ID.");
    expect((await saveKey(identity, "anthropic", key, 42)).status).toBe(400);

    const saved = await saveKey(identity, "anthropic", key, " wrkspc_01TestWorkspace ");
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ lane: "own_key", key: { provider: "anthropic", status: "valid", workspace: "wrkspc_01TestWorkspace" } });

    // This fake key requires exactly wrkspc_01TestWorkspace on checks and model calls.
    const connection = await connect(identity);
    await chat(connection.socket, connection.client, "hello from a workspace", "fake Anthropic (claude-sonnet-5-5) answers: hello from a workspace");
    connection.socket.close();
  });

  it("fake vendors: `bad` and `revoked` are whole key segments, so a random key never spells them by chance", () => {
    // A random UUID suffix contains `bad` in about 0.7% of keys; such a key is an ordinary one.
    expect(keyState("sk-ant-test-good-3fbad1e2-revoked7", "sk-ant-test-")).toBe("ok");
    expect(keyState("sk-test-good-0abadc", "sk-test-")).toBe("ok");
    expect(keyState("sk-ant-test-bad-0123", "sk-ant-test-")).toBe("refused");
    expect(keyState("sk-ant-test-revoked-0123", "sk-ant-test-")).toBe("revoked");
    expect(keyState("sk-test-0123", "sk-ant-test-")).toBe("refused");
  });

  it("only takes keys from this origin, from a signed-in person", async () => {
    const identity = someone("nokey.example");
    const crossSite = await api(identity, "/api/model-key", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://evil.example" },
      body: JSON.stringify({ provider: "anthropic", key: ANTHROPIC_KEY() })
    });
    expect(crossSite.status).toBe(403);
    const anonymous = await fetchWorker(
      new Request(`${ORIGIN}/api/model-key`, { method: "POST", headers: { Origin: ORIGIN }, body: "{}" })
    );
    expect(anonymous.status).toBe(401);
    expect((await fetchWorker(new Request(`${ORIGIN}/api/entitlement`))).status).toBe(401);
  });

  it("uses an OpenAI key through OpenAI's own API, and forgets a removed key", async () => {
    const identity = someone("nokey.example");
    expect((await saveKey(identity, "openai", `sk-test-good-${crypto.randomUUID()}`)).status).toBe(200);
    const connection = await connect(identity);
    await chat(connection.socket, connection.client, "hi OpenAI", "fake OpenAI (gpt-6.1-sol) answers: hi OpenAI");
    connection.socket.close();

    const removed = await api(identity, "/api/model-key", { method: "DELETE" });
    expect(await removed.json()).toMatchObject({ lane: "none", reason: "no_key", key: null });
  });

  it("uses a Gemini key through Google's own API, handles Google's HTTP 400 API_KEY_INVALID vs non-auth 400s, and redacts AIza keys", async () => {
    const identity = someone("nokey.example");
    const stub = await stubFor(identity);
    const mark = await stub.poppyLogMark();

    const refused = await saveKey(identity, "google", "AIza-test-bad-0123456789abcdef");
    expect(refused.status).toBe(400);
    const refusedBody = await refused.text();
    expect(refusedBody).toContain("Gemini refused that key.");
    expect(refusedBody).not.toContain("AIza-test-bad");
    expect((await entitlement(identity)).key).toBeNull();

    const brokeKey = "AIza-test-broke-0123456789abcdef";
    const broke = await saveKey(identity, "google", brokeKey);
    expect(broke.status).toBe(400);
    const brokeBody = await broke.text();
    expect(JSON.parse(brokeBody).error).toBe("Gemini answered HTTP 400 (\"FAILED_PRECONDITION: Billing not enabled for key [key]\"); the key wasn't saved.");
    expect(brokeBody).not.toContain("AIza-test-broke");
    expect((await entitlement(identity)).key).toBeNull();

    const goodKey = `AIza-test-good-${crypto.randomUUID()}`;
    const saved = await saveKey(identity, "google", goodKey);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({
      lane: "own_key",
      reason: null,
      key: { provider: "google", status: "valid", source: "pasted" },
      model: { provider: "google", id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen" }
    });

    const connection = await connect(identity);
    await chat(connection.socket, connection.client, "hi Gemini", "fake Gemini (gemini-4-hydrogen) answers: hi Gemini");

    // A non-auth HTTP 400 (`INVALID_ARGUMENT` without `API_KEY_INVALID`) must NOT mark a valid Gemini key invalid.
    await send(connection, "trigger [bad-request] please");
    expect((await stub.lastAssistant()).error).toContain("Request contains an invalid argument");
    expect(await entitlement(identity)).toMatchObject({ lane: "own_key", reason: null, key: { provider: "google", status: "valid" } });

    expect((await stub.poppyLogsSince(mark)).join("\n")).not.toContain(goodKey);
    expect((await stub.poppyLogsSince(mark)).join("\n")).not.toContain(brokeKey);
    expect(await stub.demoCallCount()).toBe(0);
    connection.socket.close();
  });
});

describe("Google's key refusals", () => {
  it("counts every API_KEY_* reason as the key's, and an ordinary 400 as the request's", () => {
    expect(isKeyRefused("INVALID_ARGUMENT: API_KEY_INVALID: API key not valid. Please pass a valid API key.")).toBe(true);
    expect(isKeyRefused("INVALID_ARGUMENT: API_KEY_EXPIRED: API key expired. Please renew the API key.")).toBe(true);
    expect(isKeyRefused("PERMISSION_DENIED: API_KEY_SERVICE_BLOCKED: Requests to this API are blocked.")).toBe(true);
    expect(isKeyRefused("INVALID_ARGUMENT: Request contains an invalid argument.")).toBe(false);
    expect(isKeyRefused("FAILED_PRECONDITION: User location is not supported for the API use.")).toBe(false);
  });
});

describe("key format and redaction", () => {
  it("holds every provider's key format to its own prefixes, and redacts every kind of key, whichever provider is added", () => {
    // One example of each kind of key, by provider; each passes its own provider's check.
    const examples: Record<KeyProvider, readonly string[]> = {
      anthropic: ["sk-ant-api03-0123456789abcdef"],
      openai: ["sk-proj-0123456789abcdef", "sk-0123456789abcdefghij"],
      google: ["AQ.Ab8RN6Lx0123456789abcdef", "AIzaSyA1234567890abcdef"]
    };
    const rule: Record<KeyProvider, string> = {
      anthropic: "Anthropic API keys start with sk-ant-.",
      openai: "OpenAI API keys start with sk-.",
      google: "Gemini API keys start with AQ. or AIza."
    };
    for (const provider of KEY_PROVIDERS) {
      for (const key of examples[provider]) expect(keyFormatProblem(provider, key), `${provider} ${key}`).toBeNull();
      for (const other of KEY_PROVIDERS) {
        if (other === provider) continue;
        for (const key of examples[other]) {
          // OpenAI's `sk-` also begins Anthropic's keys, as before; every other cross-paste is refused with the provider's rule.
          if (provider === "openai" && other === "anthropic") continue;
          expect(keyFormatProblem(provider, key), `${provider} given ${other}'s ${key}`).toBe(rule[provider]);
        }
      }
    }
    for (const key of Object.values(examples).flat()) {
      // Keys may hold dots (`AQ.…`), so a full stop straight after one is taken with it, for every provider.
      expect(redactKeys(`upstream said ${key} today`), key).toBe("upstream said [key] today");
      expect(String(message(`upstream said ${key}`)), key).toBe("upstream said [secret]");
    }
  });

  it("validates Gemini key prefixes, articles and workspace rejection, and scrubs Gemini keys of both kinds from transcripts and logs", () => {
    expect(keyFormatProblem("google", "AIzaSyA1234567890abcdef")).toBeNull();
    // An auth key, as Google AI Studio has made every new key since 28 May 2026.
    expect(keyFormatProblem("google", "AQ.Ab8RN6Lx0123456789abcdef")).toBeNull();
    expect(keyFormatProblem("google", "sk-test-0123456789abcdef")).toBe("Gemini API keys start with AQ. or AIza.");
    expect(keyFormatProblem("anthropic", "AQ.Ab8RN6Lx0123456789abcdef")).toBe("Anthropic API keys start with sk-ant-.");
    expect(keyFormatProblem("google", "short")).toBe("That doesn't look like a Gemini API key.");
    expect(keyFormatProblem("anthropic", "short")).toBe("That doesn't look like an Anthropic API key.");
    expect(keyFormatProblem("openai", "short")).toBe("That doesn't look like an OpenAI API key.");
    expect(workspaceProblem("google", "wrkspc_01")).toBe("Only Anthropic keys take a workspace ID.");

    const shortGemini = "AIzaSyShortKey12";
    const fullGemini = "AIzaSyD0123456789abcdefghijklmnopqr";
    expect(redactKeys(`Error for ${fullGemini} and ${shortGemini}`)).toBe("Error for [key] and [key]");
    expect(redactKeys(`Exact ${fullGemini}`, fullGemini)).toBe("Exact [key]");
    expect(String(message(`Upstream echoed ${shortGemini} and ${fullGemini}`))).toBe("Upstream echoed [secret] and [secret]");
    const authKey = "AQ.Ab8RN6Lx0123456789abcdef_ghijkl-mnop";
    const shortAuthKey = "AQ.Ab8RN6L";
    expect(redactKeys(`Error for ${authKey} and ${shortAuthKey}`)).toBe("Error for [key] and [key]");
    expect(String(message(`Upstream echoed ${shortAuthKey} and ${authKey}`))).toBe("Upstream echoed [secret] and [secret]");

    expect(
      modelErrorCode({
        stopReason: "error",
        errorMessage: "got status: INVALID_ARGUMENT. The input token count (1100000) exceeds the maximum number of tokens allowed (1048576)."
      })
    ).toBe("context_too_long");
  });
});

describe("own keys: sealing", () => {
  it("binds a sealed key to its agent and provider: another context doesn't open it", async () => {
    const identity = someone("nokey.example");
    const key = ANTHROPIC_KEY();
    expect((await saveKey(identity, "anthropic", key)).status).toBe(200);
    const stub = await stubFor(identity);
    const [row] = JSON.parse(await stub.poppySql("SELECT sealed FROM model_keys")) as Array<{ sealed: string }>;
    const agent = testEnv.PersonalAgent.idFromName(await agentNameFor(identity)).toString();
    const other = testEnv.PersonalAgent.idFromName("someone-else").toString();
    expect(await stub.poppyOpenSealed(row!.sealed, keyContext("anthropic", agent))).toBe(key);
    expect(await stub.poppyOpenSealed(row!.sealed, keyContext("anthropic", other))).toBeNull();
    expect(await stub.poppyOpenSealed(row!.sealed, keyContext("openai", agent))).toBeNull();
  });

  it("versions sealed values, and opens ones sealed under TOKEN_ENC_KEY_PREVIOUS as stale", async () => {
    const random = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
    const oldKey = random();
    const newKey = random();
    const sealed = await new Sealer({ TOKEN_ENC_KEY: oldKey }).seal("secret", "ctx");
    expect(sealed.startsWith("v1.")).toBe(true);
    await expect(new Sealer({ TOKEN_ENC_KEY: newKey }).open(sealed, "ctx")).rejects.toThrow();
    const rotating = new Sealer({ TOKEN_ENC_KEY: newKey, TOKEN_ENC_KEY_PREVIOUS: oldKey });
    expect(await rotating.openChecked(sealed, "ctx")).toEqual({ plaintext: "secret", current: false });
    const resealed = await rotating.seal("secret", "ctx");
    expect(await rotating.openChecked(resealed, "ctx")).toEqual({ plaintext: "secret", current: true });
    // Values sealed before the prefix existed still open, and count as stale.
    expect(await new Sealer({ TOKEN_ENC_KEY: oldKey }).openChecked(sealed.slice(3), "ctx")).toEqual({ plaintext: "secret", current: false });
    await expect(rotating.open(sealed, "another ctx")).rejects.toThrow();
  });
});

describe("precedence and who pays", () => {
  it("uses a person's own key even when they are on the demo, and never calls the demo lane", async () => {
    const identity = someone("workspace.example");
    expect(await entitlement(identity)).toMatchObject({ lane: "demo", reason: null, key: null });
    expect((await saveKey(identity, "anthropic", ANTHROPIC_KEY())).status).toBe(200);
    expect(await entitlement(identity)).toMatchObject({ lane: "own_key", model: { provider: "anthropic", id: "claude-sonnet-5-5" } });
    const connection = await connect(identity);
    await chat(connection.socket, connection.client, "who answers?", "fake Anthropic (claude-sonnet-5-5) answers: who answers?");
    expect(await (await stubFor(identity)).demoCallCount()).toBe(0);
    connection.socket.close();
  });

  it("sends own-key calls only to pi-ai's vendor providers, never the AI binding", () => {
    const providers = nativeProviders();
    expect(providers.map((provider) => provider.id)).toEqual(["anthropic", "openai", "google"]);
    const googleModels = providers.find((provider) => provider.id === "google")!.getModels();
    expect(googleModels.filter((model) => model.id === "gemini-4-hydrogen")).toHaveLength(1);
  });

  it("sends demo calls to the gateway's Anthropic passthrough, tagged with the agent and its budget domain, and prices them by pi-ai's catalog", async () => {
    const requests: GatewayRequest[] = [];
    const runs: RunCall[] = [];
    const usage = { input_tokens: 1_234, output_tokens: 567 };
    const binding = fakeGateway({ requests, runs, answer: () => anthropicStream("hello", usage) });
    const { provider, model } = gatewayDemoLane({ ...env, AI: binding }, { u: "agent-hash", d: "corp.example" });
    // pi-ai's own Anthropic entry, by pi's name, under its own provider id.
    expect({ provider: model.provider, id: model.id, api: model.api }).toEqual({ provider: "anthropic", id: "claude-sonnet-5-5", api: "anthropic-messages" });
    expect(provider.id).toBe("anthropic");
    const models = createModels({ authContext: NO_AMBIENT_AUTH });
    models.setProvider(provider);
    const message = await models.streamSimple(model, { messages: [{ role: "user", content: "hi", timestamp: Date.now() }] } as never).result();
    expect(message.stopReason, message.errorMessage ?? "").toBe("stop");
    // Never AI Gateway's catalog path, which refuses pi-ai's effort messages.
    expect(runs).toEqual([]);
    expect(requests).toHaveLength(1);
    const [request] = requests;
    expect({ gateway: request!.gateway, route: request!.route, model: request!.body.model }).toEqual({ gateway: "demo", route: "anthropic/v1/messages", model: "claude-sonnet-5-5" });
    expect(JSON.parse(request!.headers["cf-aig-metadata"] ?? "{}")).toEqual({ u: "agent-hash", d: "corp.example" });
    // The gateway holds the key: none leaves the Worker.
    expect(request!.headers["x-api-key"]).toBeUndefined();
    expect(request!.headers.authorization).toBeUndefined();
    expect(message.usage).toMatchObject({ input: usage.input_tokens, output: usage.output_tokens });
    // What the ledger will be charged: the catalog's price for that usage, never zero.
    const priced = calculateCost(demoCatalogModel(env), { ...message.usage, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } });
    expect(message.usage.cost.total).toBe(priced.total);
    expect(priced.total).toBeGreaterThan(0);
  });
});

describe("demo caps", () => {
  it("charges production's demo lane pi-ai's price for the usage it reports, and trips the cap on that, until the next UTC day", async () => {
    const identity = someone("metered.example");
    const stub = await stubFor(identity);
    // 50k tokens in and 70k out: under the $1 cap once, over it twice, at the catalog's prices (and well under the compaction threshold).
    const usage = { input_tokens: 50_000, output_tokens: 70_000 };
    await stub.useGatewayDemo(usage);
    const perCall = calculateCost(demoCatalogModel(testEnv), {
      input: usage.input_tokens,
      output: usage.output_tokens,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: usage.input_tokens + usage.output_tokens,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }
    }).total;
    expect(perCall).toBeGreaterThan(0.5);
    expect(perCall).toBeLessThan(1);

    const connection = await connect(identity);
    await send(connection, "first");
    expect((await stub.lastAssistant()).text).toBe("metered answer");
    expect(await entitlement(identity)).toMatchObject({ lane: "demo", demo: { spentUsd: perCall, capUsd: 1 } });
    await send(connection, "second");
    expect(await entitlement(identity)).toMatchObject({ lane: "none", reason: "user_cap", demo: { spentUsd: 2 * perCall } });
    await send(connection, "third");
    expect(await stub.demoCallCount()).toBe(2);
    expect((await stub.lastAssistant()).error).toContain("you've used today's demo allowance");

    // The next UTC day starts afresh.
    await stub.demoAdvance(24 * 60 * 60 * 1000);
    expect(await entitlement(identity)).toMatchObject({ lane: "demo", demo: { spentUsd: 0 } });
    connection.socket.close();
  });

  it("refuses a call once the person has spent today's cap, before calling", async () => {
    const identity = someone("capped-user.example");
    const stub = await stubFor(identity);
    const connection = await connect(identity);
    await chat(connection.socket, connection.client, "[cost 0.6] one");
    await chat(connection.socket, connection.client, "[cost 0.6] two");
    expect(await stub.demoCallCount()).toBe(2);
    expect(await entitlement(identity)).toMatchObject({ lane: "none", reason: "user_cap", demo: { capUsd: 1, domainCapped: false } });
    expect((await entitlement(identity)).demo?.spentUsd).toBeCloseTo(1.2);

    await send(connection, "three");
    expect(await stub.demoCallCount()).toBe(2);
    expect((await stub.lastAssistant()).error).toContain("you've used today's demo allowance");
    const cards = JSON.parse(await stub.poppyCards()) as Array<{ id: string; open: boolean; text: string }>;
    expect(cards.find((card) => card.id === "model-access")).toMatchObject({ open: true });
    connection.socket.close();
  });

  it("refuses everyone in a Workspace domain once the domain has spent its cap", async () => {
    const first = someone("capped-domain.example");
    const second = someone("capped-domain.example");
    const a = await connect(first);
    const b = await connect(second);
    await chat(a.socket, a.client, "[cost 0.9] from the first");
    await chat(b.socket, b.client, "[cost 0.9] from the second");
    expect(await entitlement(first)).toMatchObject({ lane: "none", reason: "domain_cap", demo: { domainCapped: true, domain: "capped-domain.example" } });
    expect(await entitlement(second)).toMatchObject({ lane: "none", reason: "domain_cap" });

    await send(a, "again from the first");
    expect(await (await stubFor(first)).demoCallCount()).toBe(1);
    expect((await (await stubFor(first)).lastAssistant()).error).toContain("your organisation (capped-domain.example) has used today's demo allowance");
    // Someone in another domain is unaffected.
    expect(await entitlement(someone("workspace.example"))).toMatchObject({ lane: "demo" });
    a.socket.close();
    b.socket.close();
  });

  it("says the personal accounts' shared allowance ran out, never an organisation, for a personal Google or GitHub account", async () => {
    // octo, on the demo by GitHub id: the personal pool, so the entitlement names no domain.
    const demo = (await entitlement({ provider: "github", sub: "4242", email: null, domain: null })).demo;
    expect(demo).toMatchObject({ domain: null });
    const capped: Entitlement = { lane: "none", reason: "domain_cap", key: null, model: null, demo: { ...demo!, domainCapped: true } };
    expect(refusalText(capped)).toBe(
      "Model calls are paused: today's shared demo allowance for personal accounts is used up. It resets at midnight UTC, or add your own key in Settings."
    );
    expect(refusalText(capped)).not.toMatch(/organisation/);
  });

  it("holds a background turn past the cap, with a notice, and never calls the model for it", async () => {
    const identity = someone("capped-background.example");
    const stub = await stubFor(identity);
    const connection = await connect(identity);
    await chat(connection.socket, connection.client, "[cost 1.1] spend it all");
    expect(await stub.demoCallCount()).toBe(1);

    await stub.backgroundTurn("[company message] Acme: your order shipped", "op-background-1");
    expect(await stub.demoCallCount()).toBe(1);
    expect(JSON.parse(await stub.poppySql("SELECT operation_id FROM model_paused"))).toEqual([{ operation_id: "op-background-1" }]);
    const card = (JSON.parse(await stub.poppyCards()) as Array<{ id: string; open: boolean; text: string }>).find((item) => item.id === "model-access");
    expect(card?.open).toBe(true);
    expect(card?.text).toContain("1 update from a Company is waiting for it.");
    connection.socket.close();
  });
});

describe("someone taken off the lists", () => {
  const NOBODY = { emails: [], domains: [], github: {} };

  it("makes no model call for a Company message's background turn, on the demo or their own key, and holds it until they're back", async () => {
    const onDemoOnly = someone("workspace.example");
    const withKey = someone("nokey.example");
    expect((await saveKey(withKey, "anthropic", ANTHROPIC_KEY())).status).toBe(200);
    for (const identity of [onDemoOnly, withKey]) {
      const stub = await stubFor(identity);
      expect((await api(identity, "/api/entitlement")).status).toBe(200);
      const calls = await stub.demoCallCount();
      await stub.deploymentOverride({ SIGNIN_ALLOWLIST: NOBODY });
      expect(await stub.entitlement(identity)).toMatchObject({ lane: "none", reason: "signed_out" });

      await stub.backgroundTurn("[company message] Acme: your order shipped", "op-removed-1");
      expect(await stub.demoCallCount()).toBe(calls);
      expect(await stub.poppyTranscript()).not.toContain("Acme: your order shipped");
      expect(JSON.parse(await stub.poppySql("SELECT operation_id FROM model_paused"))).toEqual([{ operation_id: "op-removed-1" }]);

      // Back on the list: their next signed-in request lets it through.
      await stub.deploymentOverride({});
      expect((await api(identity, "/api/entitlement")).status).toBe(200);
      expect(JSON.parse(await stub.poppySql("SELECT COUNT(*) AS n FROM model_paused"))).toEqual([{ n: 0 }]);
      await until(async () => (await stub.poppyTranscript()).includes("Acme: your order shipped") || undefined);
    }
  });
});

describe("no key", () => {
  it("makes no model calls, says so, and runs held background turns once a key is added", async () => {
    const identity = someone("nokey.example");
    const stub = await stubFor(identity);
    expect(await entitlement(identity)).toMatchObject({ lane: "none", reason: "no_key", demo: null, key: null });

    const connection = await connect(identity);
    await send(connection, "anyone there?");
    expect((await stub.lastAssistant()).error).toContain("this agent has no model key");
    expect(await stub.demoCallCount()).toBe(0);

    await stub.backgroundTurn("[company message] Acme: a reply arrived", "op-held-1");
    expect(JSON.parse(await stub.poppySql("SELECT COUNT(*) AS n FROM model_paused"))).toEqual([{ n: 1 }]);

    expect((await saveKey(identity, "anthropic", ANTHROPIC_KEY())).status).toBe(200);
    expect(JSON.parse(await stub.poppySql("SELECT COUNT(*) AS n FROM model_paused"))).toEqual([{ n: 0 }]);
    await connection.client.until(() =>
      connection.client.texts().includes("assistant: fake Anthropic (claude-sonnet-5-5) answers: [company message] Acme: a reply arrived")
    );
    const card = (JSON.parse(await stub.poppyCards()) as Array<{ id: string; open: boolean }>).find((item) => item.id === "model-access");
    expect(card?.open).toBe(false);
    // Closed and kept out of the chat, as a dismissed card is: the warning going away says it.
    expect(JSON.parse(await stub.poppySql("SELECT updated_at FROM poppy_cards WHERE id = 'model-access'"))).toEqual([{ updated_at: 0 }]);
    connection.socket.close();
  });
});

describe("a key the vendor stops accepting", () => {
  it("marks the key invalid on a 401, stops model calls, and never falls back to the demo", async () => {
    const identity = someone("workspace.example");
    const stub = await stubFor(identity);
    const key = `sk-ant-test-revoked-${crypto.randomUUID()}`;
    expect((await saveKey(identity, "anthropic", key)).status).toBe(200);

    const connection = await connect(identity);
    await send(connection, "are you there?");
    expect((await stub.lastAssistant()).error).toContain("Anthropic refused your key.");
    expect(await entitlement(identity)).toMatchObject({ lane: "none", reason: "key_invalid", key: { provider: "anthropic", status: "invalid" } });
    const card = (JSON.parse(await stub.poppyCards()) as Array<{ id: string; open: boolean; text: string }>).find((item) => item.id === "model-access");
    expect(card).toMatchObject({ open: true });
    expect(card?.text).toContain("It won't use the demo instead.");

    await send(connection, "still there?");
    expect((await stub.lastAssistant()).error).toContain("refused your key");
    expect(await stub.demoCallCount()).toBe(0);
    expect(await stub.poppyDumpStorage()).not.toContain(key);
    connection.socket.close();
  });

  it("marks a revoked Gemini key invalid on Google's HTTP 400 API_KEY_INVALID, logs key_refused, and never falls back to the demo", async () => {
    const identity = someone("workspace.example");
    const stub = await stubFor(identity);
    const mark = await stub.poppyLogMark();
    const key = `AIza-test-revoked-${crypto.randomUUID()}`;
    expect((await saveKey(identity, "google", key)).status).toBe(200);

    const connection = await connect(identity);
    await send(connection, "are you there Gemini?");
    expect((await stub.lastAssistant()).error).toContain("Gemini refused your key.");
    expect(await entitlement(identity)).toMatchObject({ lane: "none", reason: "key_invalid", key: { provider: "google", status: "invalid" } });
    const card = (JSON.parse(await stub.poppyCards()) as Array<{ id: string; open: boolean; text: string }>).find((item) => item.id === "model-access");
    expect(card).toMatchObject({ open: true });
    expect(card?.text).toContain("Gemini refused your key,");
    expect(card?.text).toContain("It won't use the demo instead.");

    const recentLogs = (await stub.poppyLogsSince(mark)).join("\n");
    expect(recentLogs).toContain('"code":"key_refused"');
    expect(recentLogs).toContain('"errors":{"key_refused":1}');
    expect(recentLogs).not.toContain(key);
    expect(await stub.demoCallCount()).toBe(0);
    expect(await stub.poppyDumpStorage()).not.toContain(key);
    connection.socket.close();
  });

  it("marks an expired Gemini key invalid on Google's HTTP 400 API_KEY_EXPIRED, as a revoked one", async () => {
    const identity = someone("workspace.example");
    const stub = await stubFor(identity);
    expect((await saveKey(identity, "google", `AIza-test-expired-${crypto.randomUUID()}`)).status).toBe(200);
    const connection = await connect(identity);
    await send(connection, "still on?");
    expect((await stub.lastAssistant()).error).toContain("Gemini refused your key.");
    expect(await entitlement(identity)).toMatchObject({ lane: "none", reason: "key_invalid", key: { provider: "google", status: "invalid" } });
    expect(await stub.demoCallCount()).toBe(0);
    connection.socket.close();
  });
});

describe("a vendor that never answers", () => {
  const model = { api: "anthropic-messages", provider: "anthropic", id: "claude-sonnet-5-5" } as Model<Api>;
  /** A stream that sends nothing until its request is aborted, as a request that never gets a response. */
  function silent(record: { signal?: AbortSignal }) {
    return (signal: AbortSignal) => {
      record.signal = signal;
      return createAssistantMessageEventStream();
    };
  }
  const answer = (text: string): AssistantMessage => ({
    role: "assistant", content: [{ type: "text", text }], api: model.api, provider: model.provider, model: model.id,
    usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
    stopReason: "stop", timestamp: Date.now()
  });

  it("ends a call with no response by its deadline as a timeout pi retries, aborting the request", async () => {
    const record: { signal?: AbortSignal } = {};
    const stream = withResponseDeadline(model, undefined, responseDeadline(30), silent(record));
    const events: string[] = [];
    for await (const event of stream) events.push(event.type);
    const failed = await stream.result();
    expect(events).toEqual(["error"]);
    expect(failed).toMatchObject({ stopReason: "error", content: [] });
    expect(failed.errorMessage).toMatch(/^No answer began within \d+ seconds?, so the request timed out\.$/);
    expect(record.signal?.aborted, "the request is aborted").toBe(true);
    expect(isRetryableAssistantError(failed), "pi retries it").toBe(true);
    expect(modelErrorCode(failed)).toBe("timeout");
  });

  it("ends once, as timed out, when the aborted request reports its own failure after the deadline", async () => {
    const stream = withResponseDeadline(model, undefined, responseDeadline(30), (signal) => {
      const inner = createAssistantMessageEventStream();
      // As pi-ai's providers do: an aborted request ends its stream with an abort of its own.
      signal.addEventListener("abort", () => {
        const aborted = { ...answer(""), content: [], stopReason: "aborted" as const, errorMessage: "Request was aborted" };
        inner.push({ type: "error", reason: "aborted", error: aborted });
        inner.end(aborted);
      });
      return inner;
    });
    const events: string[] = [];
    for await (const event of stream) events.push(event.type === "error" ? `${event.type}: ${event.error.errorMessage}` : event.type);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatch(/^error: No answer began within .*timed out\.$/);
    expect((await stream.result()).stopReason).toBe("error");
  });

  it("takes only a whole, positive number of milliseconds as a deadline", () => {
    for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(() => responseDeadline(bad)).toThrow(/whole, positive number of milliseconds/);
    expect(responseDeadline(1)).toBe(1);
  });

  it("leaves a stop pi asked for as an abort, and a response that began before the deadline uncut", async () => {
    const stop = new AbortController();
    const record: { signal?: AbortSignal } = {};
    const stopped = withResponseDeadline(model, stop.signal, responseDeadline(30), (signal) => {
      record.signal = signal;
      const inner = createAssistantMessageEventStream();
      signal.addEventListener("abort", () => {
        const aborted = { ...answer(""), content: [], stopReason: "aborted" as const, errorMessage: "Request was aborted" };
        inner.push({ type: "error", reason: "aborted", error: aborted });
        inner.end(aborted);
      });
      return inner;
    });
    stop.abort();
    expect(record.signal?.aborted).toBe(true);
    expect(await stopped.result()).toMatchObject({ stopReason: "aborted", errorMessage: "Request was aborted" });

    const slow = withResponseDeadline(model, undefined, responseDeadline(30), () => {
      const inner = createAssistantMessageEventStream();
      const partial = answer("");
      inner.push({ type: "start", partial });
      setTimeout(() => {
        inner.push({ type: "done", reason: "stop", message: answer("late but whole") });
        inner.end(answer("late but whole"));
      }, 90);
      return inner;
    });
    expect(await slow.result()).toMatchObject({ stopReason: "stop", content: [{ type: "text", text: "late but whole" }] });
  });

  it("answers after a request that got no response, on the retry (adewale/pda#86)", async () => {
    const identity = someone("workspace.example");
    const stub = await stubFor(identity);
    // The deadline ends before the fake's hold; the retry follows it by at least the smallest base delay, so never
    // before the hold ends, as Miniflare may queue the retry behind the held request.
    const deadline = SILENT_HOLD_MS - BASE_DELAY_MS.min;
    await stub.setResponseDeadline(deadline);
    expect((await saveKey(identity, "anthropic", ANTHROPIC_KEY())).status).toBe(200);
    const connection = await connect(identity);
    const text = `Hello [silent:${crypto.randomUUID()}:1]`;
    await send(connection, text);
    const { client } = connection;
    expect(client.texts()).toContain(`assistant: fake Anthropic (claude-sonnet-5-5) answers: ${text}`);
    const errors = client.view().messages.flatMap((m) => (m.role === "assistant" && "error" in m && m.error ? [m.error] : []));
    expect(errors).toEqual([`No answer began within ${Math.round(deadline / 1000)} seconds, so the request timed out.`]);
    expect(await stub.ownKeyRequests()).toHaveLength(2);
    connection.socket.close();
  });
});

describe("only Anthropic, OpenAI and Gemini keys", () => {
  it("has no OpenRouter sign-in, and refuses a pasted key for any other provider", async () => {
    const identity = someone("nokey.example");
    expect((await api(identity, "/auth/openrouter/start")).status).toBe(404);
    expect((await api(identity, "/auth/openrouter/callback?code=x&state=y")).status).toBe(404);
    const refused = await saveKey(identity, "openrouter", `sk-or-v1-${crypto.randomUUID()}`);
    expect(refused.status).toBe(400);
    expect(await refused.text()).toContain("Choose Anthropic, OpenAI or Gemini.");
    expect((await entitlement(identity)).key).toBeNull();
  });

  it("deletes an OpenRouter key stored before that lane was removed, unopened, and falls back as if there were none", async () => {
    const stored = async (identity: Identity) => {
      const stub = await stubFor(identity);
      await entitlement(identity); // creates the table
      await stub.poppySql(
        "INSERT INTO model_keys (slot, provider, sealed, status, source, added_at) VALUES (1, 'openrouter', 'v1.not-a-real-seal', 'valid', 'openrouter', ?)",
        Date.now()
      );
      return stub;
    };

    const nokey = someone("nokey.example");
    const stub = await stored(nokey);
    expect(await entitlement(nokey)).toMatchObject({ lane: "none", reason: "no_key", key: null });
    expect(JSON.parse(await stub.poppySql("SELECT COUNT(*) AS n FROM model_keys"))).toEqual([{ n: 0 }]);
    const connection = await connect(nokey);
    await send(connection, "still answering?");
    expect((await stub.lastAssistant()).error).toContain("this agent has no model key");
    connection.socket.close();

    const onDemo = someone("workspace.example");
    await stored(onDemo);
    expect(await entitlement(onDemo)).toMatchObject({ lane: "demo", reason: null, key: null });
  });
});

describe("SIGNUP", () => {
  it("allowlist: lets in owners and the sign-in allowlist only, as before", async () => {
    const me = (identity: Identity, overrides: Partial<Env> = {}) => api(identity, "/api/me", {}, overrides);
    expect((await me(someone("workspace.example"))).status).toBe(200);
    expect((await me(someone("stranger.example"))).status).toBe(401);
    expect((await me({ provider: "google", sub: "owner-sub", email: "owner@example.com", domain: null })).status).toBe(200);
    expect((await me({ provider: "github", sub: "4141", email: null, domain: null })).status).toBe(200);
  });

  it("open: lets anyone in, who then needs a key unless they are on the demo", async () => {
    const stranger = someone("stranger.example");
    const open = { SIGNUP: "open" } as unknown as Partial<Env>;
    // The Worker and the agent read the same vars in production; here each is given them.
    await (await stubFor(stranger)).deploymentOverride({ SIGNUP: "open" });
    expect((await api(stranger, "/api/me", {}, open)).status).toBe(200);
    const response = await api(stranger, "/api/entitlement", {}, open);
    expect(await response.json()).toMatchObject({ lane: "none", reason: "no_key", demo: null });
  });
});

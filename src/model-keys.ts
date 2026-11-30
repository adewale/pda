import type { AuthContext, Credential, CredentialInfo, CredentialStore } from "@earendil-works/pi-ai";
import { isKeyProvider, PROVIDER_LABEL, type KeyProvider } from "./config";
import type { Sealer } from "./poppy/store";
import { literal } from "./decode";
import { departure, ours, sentence, show, shown, type Problem } from "./diagnostic";
import { integer, nullable, one, table, text, textOf } from "./rows";

export { PROVIDER_LABEL } from "./config";

/**
 * A person's own model key, in their own agent's SQLite, sealed with the
 * `Sealer` (AES-GCM under `TOKEN_ENC_KEY`) with additional data binding it to
 * this agent and provider, so a sealed key copied to another agent, or
 * relabelled as another provider, fails to open.
 *
 * The key is opened only to make a model request (through pi-ai's
 * `CredentialStore`) or to check it with the provider. It is never sent to
 * the page, logged, put in the transcript or the Activity log, or reachable
 * by a model tool: the tools see Poppy, never this table.
 */

const SCHEMA = `CREATE TABLE IF NOT EXISTS model_keys (
  slot INTEGER PRIMARY KEY CHECK (slot = 1),
  provider TEXT NOT NULL,
  sealed TEXT NOT NULL,
  status TEXT NOT NULL,
  source TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  invalid_at INTEGER,
  workspace TEXT,
  generation TEXT
)`;

/** What the page may know about the key: never the key, nor any part of it. */
export type KeyInfo = {
  readonly provider: KeyProvider;
  /** `invalid` after the provider refused it: no model calls until it is replaced. */
  readonly status: "valid" | "invalid";
  /** Pasted in Settings: the only way a key arrives. */
  readonly source: "pasted";
  readonly addedAt: number;
  /** An Anthropic workspace ID, for a key that belongs to an organisation rather than one workspace. Not a secret. */
  readonly workspace: string | null;
};

/** Identifies one saved key internally, across calls and encryption-key rotation. */
export type KeyVersion = { readonly provider: KeyProvider; readonly generation: string };

/** The additional data a key is sealed with. */
export function keyContext(provider: KeyProvider, agent: string): string {
  return `model-key:v1:${provider}:${agent}`;
}

/**
 * `provider` and `source` are any text here: a key for a provider this agent
 * no longer takes (OpenRouter's, connected rather than pasted) is found, and
 * deleted, by `#row` before the rest of its row is read.
 */
const keysTable = table("model_keys", {
  slot: integer,
  provider: text,
  sealed: text,
  status: textOf(literal("valid", "invalid")),
  source: text,
  added_at: integer,
  invalid_at: nullable(integer),
  workspace: nullable(text),
  generation: nullable(text)
});
const keyRow = keysTable.pick("provider", "sealed", "status", "source", "added_at", "workspace", "generation");

type Row = {
  provider: KeyProvider;
  sealed: string;
  status: "valid" | "invalid";
  source: "pasted";
  added_at: number;
  workspace: string | null;
  generation: string;
};

/** The one key slot of one agent. */
export class ModelKeys {
  readonly #sql: SqlStorage;
  readonly #sealer: () => Sealer;
  readonly #agent: string;

  /** `agent` is the Durable Object's id; `sealer` is created on first use, so a missing `TOKEN_ENC_KEY` breaks only keys. */
  constructor(sql: SqlStorage, sealer: () => Sealer, agent: string) {
    this.#sql = sql;
    this.#sealer = sealer;
    this.#agent = agent;
    sql.exec(SCHEMA);
    // Agents created before workspace IDs: add the column in place.
    const columns = sql.exec("PRAGMA table_info(model_keys)").toArray() as { name: string }[];
    if (!columns.some((column) => column.name === "workspace")) sql.exec("ALTER TABLE model_keys ADD COLUMN workspace TEXT");
    if (!columns.some((column) => column.name === "generation")) sql.exec("ALTER TABLE model_keys ADD COLUMN generation TEXT");
  }

  #row(): Row | undefined {
    const row = one(this.#sql, keyRow, "SELECT provider, sealed, status, source, added_at, workspace, generation FROM model_keys WHERE slot = 1");
    if (!row) return undefined;
    const { provider } = row;
    if (!isKeyProvider(provider)) {
      // A key for a provider this agent no longer takes (an OpenRouter key
      // stored before that lane was removed): deleted unopened, so the agent
      // falls back to the demo or "needs a key" instead of failing every call.
      this.#sql.exec("DELETE FROM model_keys WHERE slot = 1 AND provider = ?", provider);
      return undefined;
    }
    const generation = row.generation ?? crypto.randomUUID();
    if (row.generation === null) this.#sql.exec("UPDATE model_keys SET generation = ? WHERE slot = 1 AND generation IS NULL", generation);
    return { ...row, provider, generation, source: literal("pasted")(row.source, "model_keys row.source") };
  }

  info(): KeyInfo | null {
    return this.current()?.info ?? null;
  }

  /** The public description and private version are read from the same row. */
  current(): { readonly info: KeyInfo; readonly version: KeyVersion } | null {
    const row = this.#row();
    return row ? {
      info: { provider: row.provider, status: row.status, source: row.source, addedAt: row.added_at, workspace: row.workspace ?? null },
      version: { provider: row.provider, generation: row.generation }
    } : null;
  }

  isCurrent(version: KeyVersion): boolean {
    const row = this.#row();
    return row?.provider === version.provider && row.generation === version.generation;
  }

  /** Seal and store a key, with its Anthropic workspace ID if it needs one, replacing any other. */
  async put(provider: KeyProvider, key: string, workspace: string | null = null): Promise<void> {
    const sealed = await this.#sealer().seal(key, keyContext(provider, this.#agent));
    this.#sql.exec(
      `INSERT OR REPLACE INTO model_keys (slot, provider, sealed, status, source, added_at, invalid_at, workspace, generation)
       VALUES (1, ?, ?, 'valid', 'pasted', ?, NULL, ?, ?)`,
      provider,
      sealed,
      Date.now(),
      workspace,
      crypto.randomUUID()
    );
  }

  remove(): void {
    this.#sql.exec("DELETE FROM model_keys");
  }

  /** Invalidate only the saved key that the failed request used. */
  markInvalid(version: KeyVersion): boolean {
    return one(this.#sql, keysTable.pick("slot"), "UPDATE model_keys SET status = 'invalid', invalid_at = ? WHERE slot = 1 AND provider = ? AND generation = ? AND status = 'valid' RETURNING slot", Date.now(), version.provider, version.generation) !== undefined;
  }

  /** The plaintext key for `provider`, only while it is valid. Re-seals a key sealed under the previous `TOKEN_ENC_KEY`. */
  async open(provider: string, version?: KeyVersion): Promise<string | undefined> {
    const row = this.#row();
    if (!row || row.provider !== provider || row.status !== "valid" || (version && (row.provider !== version.provider || row.generation !== version.generation))) return undefined;
    const sealer = this.#sealer();
    const context = keyContext(row.provider, this.#agent);
    const { plaintext, current } = await sealer.openChecked(row.sealed, context);
    if (!current) {
      this.#sql.exec(
        "UPDATE model_keys SET sealed = ? WHERE slot = 1 AND sealed = ?",
        await sealer.seal(plaintext, context),
        row.sealed
      );
    }
    const after = this.#row();
    return after?.generation === row.generation && after.status === "valid" ? plaintext : undefined;
  }
}

/**
 * pi-ai's credential store over the sealed key. Read-only: pi never writes
 * keys here, Settings does.
 */
export class SealedCredentialStore implements CredentialStore {
  readonly #keys: ModelKeys;
  readonly #version: KeyVersion | undefined;

  constructor(keys: ModelKeys, version?: KeyVersion) {
    this.#keys = keys;
    this.#version = version;
  }

  async read(providerId: string): Promise<Credential | undefined> {
    const key = await this.#keys.open(providerId, this.#version);
    return key === undefined ? undefined : { type: "api_key", key };
  }

  async list(): Promise<readonly CredentialInfo[]> {
    if (this.#version && !this.#keys.isCurrent(this.#version)) return [];
    const info = this.#keys.info();
    return info?.status === "valid" ? [{ providerId: info.provider, type: "api_key" }] : [];
  }

  async modify(providerId: string, fn: (current: Credential | undefined) => Promise<Credential | undefined>): Promise<Credential | undefined> {
    // pi asks only to refresh OAuth credentials, which are never stored here.
    const current = await this.read(providerId);
    await fn(current);
    return current;
  }

  async delete(): Promise<void> {
    // Keys are removed from Settings only.
  }
}

/**
 * No ambient credentials. pi-ai's default auth context reads `process.env`,
 * which under `nodejs_compat` holds this Worker's vars and secrets: a stray
 * `ANTHROPIC_API_KEY` secret would otherwise become everyone's key.
 */
export const NO_AMBIENT_AUTH: AuthContext = {
  env: async () => undefined,
  fileExists: async () => false
};

/**
 * How each vendor's keys begin. Google AI Studio has created every new key as
 * an auth key (`AQ.…`, bound to a service account) since 28 May 2026; keys
 * made before then are standard keys (`AIza…`).
 */
const PREFIXES: Readonly<Record<KeyProvider, readonly string[]>> = { anthropic: ["sk-ant-"], openai: ["sk-"], google: ["AQ.", "AIza"] };

/**
 * A format problem with a pasted key, or null. Never repeats the key, not
 * even in part, so these are facts about the rule: what was got is a secret.
 */
export function keyFormatProblem(provider: KeyProvider, key: string): Problem | null {
  const label = show.name(PROVIDER_LABEL[provider]);
  if (key.length < 20 || key.length > 512 || !/^[\x21-\x7e]+$/.test(key)) {
    return /^[AEIOU]/i.test(PROVIDER_LABEL[provider])
      ? shown`That doesn't look like an ${label} API key.`
      : shown`That doesn't look like a ${label} API key.`;
  }
  if (!PREFIXES[provider].some((prefix) => key.startsWith(prefix))) {
    return shown`${label} API keys start with ${show.list(PREFIXES[provider].map((prefix) => show.name(prefix)), "or")}.`;
  }
  return null;
}

/**
 * Anthropic's header naming the workspace a request is billed to. A key
 * created inside a workspace needs none; a key that belongs to the whole
 * organisation is refused (400) without it.
 */
export const ANTHROPIC_WORKSPACE_HEADER = "anthropic-workspace-id";

/** A problem with an optional workspace ID, or null. */
export function workspaceProblem(provider: KeyProvider, workspace: string | null): Problem | null {
  if (workspace === null) return null;
  if (provider !== "anthropic") return ours("Only Anthropic keys take a workspace ID.");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(workspace)) return departure(ours("the workspace ID"), ours("letters, digits, _ and -, like wrkspc_01…"), show.value(workspace), ours("Copy it from the Anthropic Console"));
  return null;
}

/** A free, read-only request that only a working key passes: list models. No tokens are spent. */
export function keyCheckRequest(provider: KeyProvider, key: string, workspace: string | null = null): Request {
  switch (provider) {
    case "anthropic":
      return new Request("https://api.anthropic.com/v1/models?limit=1", {
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", ...(workspace ? { [ANTHROPIC_WORKSPACE_HEADER]: workspace } : {}) }
      });
    case "openai":
      return new Request("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${key}` } });
    case "google":
      return new Request("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", {
        headers: { "x-goog-api-key": key }
      });
  }
}

export type KeyCheck = { ok: true } | { ok: false; status: 400 | 502; error: string };

/** Longest provider reason shown with a failed key check. */
const REASON_MAX_CHARS = 400;

/**
 * The provider's own reason for refusing a request, from its error JSON
 * (`{ error: { type, status, details, message } }`, Anthropic's, OpenAI's and
 * Google's shapes), read from at most 4 KB, with anything key-like redacted.
 * Null when there is none.
 */
async function providerReason(response: Response, key: string): Promise<string | null> {
  try {
    const reader = response.body?.getReader();
    if (!reader) return null;
    let text = "";
    const decoder = new TextDecoder();
    while (text.length < 4096) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    await reader.cancel();
    const error = (JSON.parse(text) as { error?: { type?: unknown; status?: unknown; message?: unknown; details?: unknown } }).error;
    const message = typeof error?.message === "string" ? error.message : "";
    const code = typeof error?.type === "string" ? error.type : typeof error?.status === "string" ? error.status : "";
    const reasons = Array.isArray(error?.details)
      ? error.details.flatMap((detail) =>
          detail && typeof detail === "object" && typeof (detail as { reason?: unknown }).reason === "string"
            ? [(detail as { reason: string }).reason]
            : []
        )
      : [];
    const reason = redactKeys([code, ...reasons, message].filter(Boolean).join(": "), key).replace(/\s+/g, " ").trim();
    return reason ? reason.slice(0, REASON_MAX_CHARS) : null;
  } catch {
    return null;
  }
}

/**
 * Ask the provider whether the key works. A refusal of the key itself (401,
 * 403, or Google's 400 `API_KEY_INVALID`) says only that; any other answer
 * quotes the provider's reason (redacted), since it is usually about the
 * account, such as its credit.
 */
export async function checkKey(
  provider: KeyProvider,
  key: string,
  fetcher: (request: Request) => Promise<Response>,
  workspace: string | null = null
): Promise<KeyCheck> {
  const label = show.name(PROVIDER_LABEL[provider]);
  let response: Response;
  try {
    response = await fetcher(keyCheckRequest(provider, key, workspace));
  } catch {
    return { ok: false, status: 502, error: sentence(shown`Couldn't reach ${label} to check the key. Try again.`) };
  }
  if (response.ok) {
    await response.body?.cancel();
    return { ok: true };
  }
  if (response.status === 401 || response.status === 403) {
    await response.body?.cancel();
    return { ok: false, status: 400, error: sentence(shown`${label} refused that key.`) };
  }
  const reason = await providerReason(response, key);
  // Google refuses a bad key with 400 and a reason, not 401 (decision 58); another vendor's 400 is about the request.
  if (provider === "google" && response.status === 400 && reason !== null && isKeyRefused(reason)) {
    return { ok: false, status: 400, error: sentence(shown`${label} refused that key.`) };
  }
  // The provider's own words, redacted: shown as theirs, quoted.
  const answered = reason ? shown`${label} answered ${show.status(response.status)} (${show.text(reason, REASON_MAX_CHARS)}); the key wasn't saved.` : shown`${label} answered ${show.status(response.status)}; the key wasn't saved.`;
  const said = provider === "anthropic" && !workspace && reason?.includes(ANTHROPIC_WORKSPACE_HEADER) ? shown`${answered} Add the key's workspace ID from the Anthropic Console, or use a key created inside a workspace.` : answered;
  // Throttling and the provider's own failures may clear on a retry; another 4xx is its answer about this key or account.
  const transient = response.status === 408 || response.status === 429 || response.status >= 500;
  return transient ? { ok: false, status: 502, error: sentence(shown`${said} Try again.`) } : { ok: false, status: 400, error: sentence(said) };
}

/** `text` with the key, and anything shaped like a provider key, replaced. For error messages that reach the transcript. */
export function redactKeys(text: string, key?: string): string {
  let out = key ? text.split(key).join("[key]") : text;
  out = out.replace(/\b(?:sk-|AIza|AQ\.)[A-Za-z0-9_*.-]{6,}/g, "[key]");
  return out;
}

/** A provider's error that means the key itself was refused. */
export function isKeyRefused(errorMessage: string | undefined): boolean {
  if (!errorMessage) return false;
  // Google names the key's own failures `API_KEY_INVALID`, `API_KEY_EXPIRED`, `API_KEY_SERVICE_BLOCKED` and other `API_KEY_*` reasons.
  return /\b401\b|authentication_error|invalid_api_key|invalid x-api-key|incorrect api key|unauthorized|\bapi_key_[a-z_]+\b|api key not valid|api key expired/i.test(errorMessage);
}

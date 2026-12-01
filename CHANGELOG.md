# Changelog

Release notes and upgrade instructions for PDA. Entries are newest first, inspired by [Pi's changelog](https://pi.dev/changelog). PDA's release number is separate from the Poppy version it speaks. **Unreleased entries describe repository changes, not a deployed release.**

## Unreleased

**Changed:**
- A model's error reads in words: who answered, the HTTP status, the vendor's code and its own words, and how long it asked to wait ([decision 60](docs/decisions.md#60-model-errors-in-words-one-card-per-failed-answer-and-googles-per-minute-limits-retried)). It was each SDK's JSON, Google's nested inside another JSON object. Errors recorded before read the same way on the page.
- A failed answer shows one card, however many times pi tried, with one **Send again**. The card says whether every attempt met the same error and opens to each one. A retry that answered, or one still to come, shows a quiet line instead.
- Retries of a failed model call are jittered per agent: each agent doubles from its own base between 1 and 1.5 seconds, so agents that meet the same failure, as on the demo lane, no longer retry in step ([decision 62](docs/decisions.md#62-retry-backoff-jittered-per-agent)).

**Fixed:**
- Gemini's per-minute limits (HTTP 429 for a quota that resets each minute) are retried; pi read Google's wording, which speaks of quota and billing, as a lasting limit and ended the turn.
- A model call whose response hasn't begun after 120 seconds is aborted and retried, instead of holding its turn on "Thinking" until the agent restarts ([decision 61](docs/decisions.md#61-a-deadline-for-a-models-response-to-begin), [adewale/pda#86](https://github.com/adewale/pda/issues/86)).

## Released 30 November 2026, third deployment (`24f3562`) — Gemini auth keys

**Deployed** commit `24f3562` as Worker version `ac76043c-d395-43cb-8a8a-c3d7ea055af2` ([receipt](docs/evidence/deployment-2026-11-30/receipt-24f3562.json)).

**Fixed:**
- A Gemini key from Google AI Studio was refused before it reached Google: AI Studio has made every new key as an auth key starting `AQ.` since 28 May 2026, and the format check accepted only `AIza`. Both are accepted now, and both are redacted from logs, transcripts and memory ([decision 58](docs/decisions.md#58-gemini-as-a-third-own-key-vendor)).

**Validation:** the full offline suite, a table test of every provider's key format and redaction (shown to fail when a prefix or a redaction is broken), CI on `24f3562`, `check:live`, and the [Gemini live check](docs/deployment-tasks.md#remaining-live-checks) with a real auth key.

## Released 30 November 2026, second deployment (`f235eb8`) — Gemini own keys

**Deployed** commit `f235eb8` as Worker version `b0910a9b-6ba9-4c68-9d56-a482682726bc` ([receipt](docs/evidence/deployment-2026-11-30/receipt-f235eb8.json)).

**Added:**
- Google Gemini as a third own-key vendor, on `gemini-4-hydrogen` from pi-ai's Google catalog ([decision 58](docs/decisions.md#58-gemini-as-a-third-own-key-vendor); [adewale/pda#74](https://github.com/adewale/pda/pull/74) by Hussain Chinoy, rebased as #85). Tool calls another model made get Google's documented skip value, so a conversation can move from the demo's Claude to Gemini.

**Upgrading:** `GEMINI_MODEL_ID` is required; the committed `wrangler.jsonc` sets it.

## Released 30 November 2026 (`87f986a`) — the demo model by pi's name

**Deployed** commit `87f986a` as Worker version `36b694d4-ed40-4b92-8cbf-d924d237dc96` ([receipt](docs/evidence/deployment-2026-11-30/receipt-87f986a.json)).

**Fixed:**
- Every demo-lane call failed after `85a1d28` was deployed: AI Gateway's `env.AI.run`, which `agents` 0.34.1 uses for a model named from the gateway's catalog, refused pi-ai's effort messages ([decision 59](docs/decisions.md#59-the-demo-model-by-pis-name-through-ai-gateways-passthrough)). The demo model now comes from pi-ai's own catalog and goes through the gateway's passthrough to Anthropic, with the request the own-key lane sends.

**Upgrading:** `DEMO_MODEL_ID` is now named as pi-ai's catalogs name it, `<provider>/<model id>`: `anthropic/claude-sonnet-5-5`, not `anthropic/claude-sonnet-5.5`. A deployment that overrides it in `deployment.local.json` must rename it; the deploy check refuses the old spelling.

**Validation:** two real turns through `dpa-gateway` from a scratch Worker before merging, CI on `87f986a`, `check:live`, and one demo message on production ([deployment-tasks](docs/deployment-tasks.md#remaining-live-checks)).

## Released 29 November 2026 (`85a1d28`) — pi 1.6.1 and agents 0.34.1

**Deployed** commit `85a1d28` as Worker version `6e6d73d9-58eb-4ec1-9165-c47a44c4260c` ([receipt](docs/evidence/deployment-2026-11-29/receipt.json)).

**Changed:**
- pi-ai, pi-durable, chord and pi-telemetry `~1.6.1`, with pi-schema, and `agents` 0.34.1 ([decision 57](docs/decisions.md#57-pi-161-and-agents-0341-a-forward-only-storage-and-the-watch-transport)). The page follows the session with Cloudflare's re-synced watch transport and loads earlier pages back to the newest reset.
- **Clear chat** resets the conversation (#72 by tomkarlo, scoped to its conversation in #82).
- Markdown reports escape a list number at its dot (#83); live interop scenarios a Company can't run are `unsupported` (#29).

**Upgrading:** storage moves forward only. pi 1.6 rebuilds `pi_tasks` (schema version 2) on each agent's first wake, and pi 1.3 refuses that database, so a bad deploy is fixed by deploying forward. Reload any tab open during the deploy.

**Known issue:** every demo-lane call failed on this release; `87f986a` fixed it.

**Validation:** the upgrade ran locally on one persistent store before production (the [record](docs/deployment-tasks.md#releases-of-26-to-30-november-2026)), CI on `85a1d28`, and `check:live`.

## Released 26 November 2026, second deployment (`c0a9a85`) — expected and got beyond the validator

**Deployed** commit `c0a9a85` as Worker version `19c7df7e-1f52-47bc-8774-8968ee1696fc` ([receipt](docs/evidence/deployment-2026-11-26-c0a9a85/receipt.json)).

**Changed:**
- Expected and got show apart, and long URLs as values, beyond the validator's results page ([decision 56](docs/decisions.md#56-the-pair-and-the-url-layout-beyond-the-validator); #81). The release records of 12, 13 and 26 November (#79) and `read_url`'s User-Agent (#80) are documentation only.

## Released 26 November 2026 (`64a04ab`) — who answered a fetch, and every diagnostic says what was expected and what was got

**Deployed** commit `64a04aba8dd113e3ee8be538cefec34ec4b9ad74` as Worker version `a46f82b9-5b50-4a9c-9850-657d13a92383`, 100% of traffic, together with the published 1.0 pin in the next section. The agent speaks Poppy 0.4 (11 November revision, upstream `ed47408`) and 1.0 (19 November revision, upstream `589743a`), both with Operations 3 ([1.0 changelog](https://personalagentprotocol.org/docs/changelog#1.0), [local snapshot](spec/version-1.0-retrieved-2026-11-19/README.md)). The [public receipt](docs/evidence/deployment-2026-11-26/receipt.json) covers public HTTP only; the [live checks](docs/deployment-tasks.md#who-answered-a-fetch-26-november-2026) of [decision 52](docs/decisions.md#52-one-fetch-for-every-document-and-who-answered-it) record what was observed and what wasn't run.

**Changed:**
- The validator and the agent fetch every document through one loop, `fetchHops` ([decision 52](docs/decisions.md#52-one-fetch-for-every-document-and-who-answered-it)), and report who answered, not only what. A status the site didn't choose is `http-failed`, a warning that leaves the outcome indeterminate, where it was an `http-status` error against the Company: Cloudflare's 520 to 527 and 530, a bot-protection refusal, 429, a status outside 200 to 599, and a dropped connection. A plain 401, 403 or 5xx stays `http-status`, with a hint.
- Every fetched document, logos included, must be served with HTTP 200 ([reading](docs/readings.md#success-status)); the agent accepted any 2xx.
- On Workers, an HTTPS port other than 443, 2053, 2083, 2087, 2096 and 8443 is refused before sending ([reading](docs/readings.md#worker-ports)); a Worker would have fetched it on 443 without saying so. A refused approved write or form is recorded as never sent, not as an unknown outcome.
- The agent names itself to Companies as `PoppyDemoAgent/1.0 (Poppy personal agent)`, and from `read_url` as `PoppyDemoAgent/1.0 (read_url; …)`. The hosted validator sends `PoppyValidator/{version} (+{its origin}/validator)` and the CLI names the source project. Neither sent a User-Agent before, and bot protection turns away requests without one first.
- A report links the pages of the version it was checked against, such as `/docs/1.0/`, and `npm run check:spec` checks each link against the pinned HTML.
- A 200 whose body is a page for people, where a document should be, is `http-web-page` ([decision 53](docs/decisions.md#53-a-web-page-where-a-document-should-be-and-what-an-unsettled-issuer-means)): indeterminate, as a 404 is, with nothing reported about its type, cache lifetime or syntax. It was a `json-syntax` error, "Unexpected character.". The agent refuses it with the same test. When protected resource metadata is unsettled that way, `prm-unsettled` notes that agents can't tell whether there is an issuer. Report text names a redirect target without its query.
- Every error says what was expected and what was got ([decision 54](docs/decisions.md#54-every-diagnostic-says-what-was-expected-and-what-was-got)). `src/diagnostic.ts` defines the shape, and every error class takes a `Problem` built from shown values, so a token or an authorization callback's `code` can't reach the text. Each validator error and warning but `http-failed` carries `expected` and `got`, and the results page shows them as a pair. The validator is 1.3.0, since the same input gives a different report.
- `scripts/*.ts` are typechecked (`tsconfig.scripts.json`), and `npm run test:node-runtime` loads the deploy check under Node after `npm ci`.

**Fixed:**
- A malformed redirect `Location` crashed the validator, whose API answered 500, and the agent's fetches.
- The CLI's Node fetcher could crash or hang on a 999, a 205 or an unrequested upgrade.
- The interop agent adapter sent no User-Agent.

**Upgrading:** no stored-state migration and no operator action. A Company's report can change for the same input; compare it with validator 1.3.0's catalog, not an earlier report.

**Validation:** on PRs #77 and #78, the full offline suite, type checks, `check:spec`, `check:docs`, `test:tooling` and `test:node-runtime`; main's CI on `64a04ab`; the public check after deploying; and the live checks linked above.

**Rollback:** redeploy `d9323da`. No stored state changes; the 1.0 pin goes back to the 13 November draft with it.

## Released 26 November 2026 (`64a04ab`) — published Poppy 1.0 (19 November 2026)

**Changed:** pin published 1.0 (14 November) to the 19 November specification and official Company kit at upstream `589743a`. The [1.0 upgrade](docs/poppy-1.0-upgrade.md) records all 22 [upstream changelog](https://personalagentprotocol.org/docs/changelog#1.0) entries. The older draft inputs remain archived; 0.4 keeps its frozen pin. No 1.1 draft features are enabled.

**Fixed:** the strict 1.0 Company and interop trace reader accept assertion lifetimes through 300 seconds and reject 301 as a violation. The trace reader also recognizes PS384 as a recommended assertion algorithm. Regression tests verify that known and unknown conversation authorization errors refresh an adequate grant without resending an accepted message, or request User consent for missing scopes while retaining earlier access. Another test adds MCP after sign-in and uses the original grant for it.

**Validation:** full offline suite, type checks, tooling, specification and documentation checks; the 133-check published kit with raw findings preserved and a separate DPoP-supplied run. See the upgrade’s verification section for counts and limitations.

**Migration:** no stored-state migration. Pending and failed sign-ins preserve existing account grants.

**Rollback:** revert this change to the 13 November 1.0 draft pin and behavior. No ledger reset is needed.

## Released 13 November 2026 (`d9323da`) — each check quotes the sentence it enforces

**Deployed** commit `d9323daa8c57ca4391890158c6f5b50b80b5cb26` as Worker version `a31f3b3e-c615-430d-a075-9adbc6983208` at 18:11 UTC, 100% of traffic, with the 1.0 draft in the next section. The public check passed: the served commit, a clean build, 0.4 at the 11 November revision and 1.0 at the 13 November draft. Its receipt wasn't kept in the repository. Rollback for the release: redeploy `ebd63f2`.

Also in this release (#67): the mock Company can send the matching `WWW-Authenticate` challenge on a successful response that carries an `authorization` event (`authorizationChallenge`, 8.11). A test checks that the agent asks for sign-in once and sends the message once. The agent already handled this; nothing had tested it.

The validator called northbound.camp invalid because `scopes_supported` lists scopes, such as `openid`, that `auth.scopes` doesn't describe. 4.7 has said the Company SHOULD describe them since 0.3's text of 3 November; our message was written from the 28 October text, when it was a MUST, and nothing compared it with later pins.

- `scope-undescribed` is a SHOULD, so a warning, and our client no longer refuses a Company over it. When the domain's protected resource metadata lists `scopes_supported`, those are the scopes checked, not the issuer's others ([reading](docs/readings.md#v04-scope-descriptions)).
- `mediated-scope-unsupported` had the same history ("all of them in `scopes_supported`" on 28 October, a SHOULD by 3 November) and is a warning too.
- Each MUST, SHOULD or Rule validator message now quotes its sentence in `requires`, and each such mock check quotes it in its basis. `npm run check:spec` fails when a runtime pin no longer has a quoted sentence, or the sentence lacks the basis's key word (`scripts/check-requirements.mjs`). Writing the quotes moved some bases without changing a severity: `mediated-grant-missing`, `nothing-offered` and `issuer-ambiguous` from MUST to Rule, `not-a-url` and `domain-invalid` from Rule to MUST, `json-duplicate-member` from SHOULD to the Guides, and `jwks-kid-duplicate` now cites RFC 7517 §4.5.
- Mock bases that quoted 0.3 wording now quote 0.4 and 1.0, among them `handoff.body` and `close.body`, which quoted an empty object that 0.4 replaced with a request ID. `version.missing` is a Rule: 3.4's sentence has no key word. `account-token.rotated-reused` rests on RFC 6749 §6, since 4.4 no longer says MUST.
- The mock no longer accepts RS256 client assertions. The 0.4 Guides dropped them ("Companies are no longer told to accept RS256 client assertions"); the mock's own description already said ES256 or PS384.
- `npm run spec:keywords -- <old> <new>` lists the sentences whose key words changed between two snapshots, and the [upgrade procedure](docs/upgrading.md) runs it before a new pin.

**Validation:** `npm run check:spec`, `npm run typecheck`, `npm test`, the interop unit tests and `npm run test:properties`.

**Rollback:** revert the commit. No stored state changes.

## Released 13 November 2026 (`d9323da`) — the 1.0 draft beside 0.4

The agent, the mock Company and the validator speak the 1.0 draft retrieved on 13 November at 15:48 UTC (upstream `bb98332`) beside 0.4 ([decision 51](docs/decisions.md#51-10-beside-04)). The [1.0 upgrade](docs/poppy-1.0-upgrade.md) gives each of its 15 changelog entries a disposition.

**On upgrade:** a Company that offers 1.0 is used at 1.0 from its next request: the Session restarts with the new declaration and keeps its account, and an open conversation keeps the version it started in (8.2). The new `poppy_dpop_keys` and `poppy_dpop_nonces` tables are created on first use. Keys held in memory before the update are lost with the restart, so each issuer's first refresh afterwards uses a new key, which is then stored; no live Company binds refresh tokens to a key yet.

- `PROTOCOL_VERSIONS` is `0.4` and `1.0`. Discovery uses the newest version a Company offers that is compatible with one the agent speaks. From 1.0 a newer minor version is compatible, so a Company serving 1.1 is used as 1.0, and every request declares `Poppy-Version: 1.0`.
- Under 1.0 each `agent.protocols` entry needs a `description`, and discovery refuses a 1.0 Company without one. `poppy_discover` gives the model the description, to choose between the Company's agent and its APIs.
- When an issuer lists `pushed_authorization_request_endpoint`, under either version, the Direct Sign-In card links to the agent's new `/poppy/sign-in` page. Opening it pushes the request with the client assertion and a DPoP proof, then redirects to the authorization endpoint with only `client_id` and `request_uri`. A browser not signed in to PDA is asked to sign in first, and nothing is pushed.
- DPoP keys are stored, sealed, by issuer and User ID, so a refresh after a restart or eviction uses the key the refresh token was issued with (1.0 4.4). The latest nonce from each server is stored too, so those proofs keep carrying it. Both tables are withheld from the data export.
- Direct Sign-In requests to a 1.x Company carry `prompt=consent`, so the Company shows its consent page even for scopes the account granted before (1.0 4.2, 10.8).
- A conversation message with a `role` the agent doesn't know is relayed as the Company's content, where it was dropped. In a 1.x conversation, a stream event with an SSE name the agent doesn't know is skipped (1.0 8.4, 8.6).
- `poppy_discover` tells the model that a Company's name comes from its own `poppy.json`, and to show the User the domain with it when unsure (1.0 10.3 and its guides).
- Fixed: the Worker forwarded `/poppy/*` requests to the person's agent with `redirect: "follow"`, so a redirect from the agent would have been followed inside the Worker rather than reaching the browser. The callback never redirected; the new sign-in page does.
- The validator has a 1.0 profile: 0.4's rules with the required descriptions (`protocol-description-empty`), a port other than 443 allowed in `organization.domain`, and ES256 and PS384 required in an issuer's listed client-assertion algorithms (`metadata-assertion-algs`). Under both versions it checks the PAR endpoint is HTTPS and reports `require_pushed_authorization_requests` without it (`par-endpoint-missing`). A newer 1.x document is checked with the 1.0 profile and noted (`version-newer-minor`).
- The mock serves 1.0 and 1.1, describes its protocols under 1.x, can offer or require PAR (`pushedAuthorization`), bind refresh tokens to their key (`bindRefreshTokens`) and stream an event a later version might add (`laterStreamEvent`). Under 1.x it takes a `context` field set to `null` as cleared. New checks: `authorize.prompt-consent`, `par.not-pushed`, `par.extra-parameters`, `par.code-key` and `dpop.refresh-key-changed`.
- The 1.0 snapshot, kit and requirement ledger are pinned in `spec/`. CI runs the 1.0 kit against the mock with [reviewed findings](test/company-kit/reviewed-findings-1.0.json), the same as the 0.4 kit's. Each request the agent sends is checked against the schemas of the kit for the version it declares.
- The Python Hypothesis client speaks 1.0 beside 0.4, and each run draws the version the mock serves, PAR and bound refresh tokens. The interop grid's `lenient-company` and `strict-company` serve 1.0, and a new `lenient-company-v04` keeps 0.4 in CI.

## Released 12 November 2026, second deployment (`ebd63f2`) — asking to contact a Company, amounts in cents, and checkout links that aren't ready

**Deployed** commit `ebd63f21fe089b0b958779e955fae33826aac99b` as Worker version `7998f2fb-6f99-4f9d-b4bc-bef08b9684b4` at 22:45 UTC, 100% of traffic. The public check passed at 23:15 UTC (the served commit, a clean build, 0.4 at the 11 November revision; [public receipt](docs/evidence/deployment-2026-11-12-ebd63f2/receipt.json)). Rollback: redeploy `c79324a`.

- When the User's request names a Company they haven't selected, the agent asks on a card with the domain, the Company's own name and the photos it would send. **Allow** sends a message from the composer that selects them; the card grants nothing itself, only a run the User started can ask, and a domain without a `poppy.json` the agent can use gets no card ([decision 50](docs/decisions.md#50-the-agent-can-ask-to-contact-a-company)). Its tool line reads "Asked you to let your agent contact shop.example", and `scripts/app-smoke.mjs --company-access-journey` follows it in Chromium from the card to the Company's terms.
- An approval card read `1200 USD` for a $12.00 order whose `terms` gave the amount in cents. Where the summary writes the amount in whole units and not as the integer, the card, its total and the differences between revisions show it in whole units ([reading](docs/readings.md#v04-terms-minor-units)).
- An approved request answered 2xx with `Retry-After`, as an order without its checkout link yet is, is sent again with the same approval and `Idempotency-Key` after the wait, up to five times, so the User no longer has to ask the agent to check. If it still isn't ready, the agent says so instead of sending it again ([reading](docs/readings.md#v04-result-not-ready)). A restart while it waits finishes the request as done, with the Company's first answer and the same note, where it used to leave the outcome unknown.
- A card no longer warns that the terms disagree with the request just because two fields share a key: a recipient's `name` in the terms was compared with a product's or a preview's `name` in the request. A terms field is now compared with a request field whose keys end with the same keys (`address.name` with `body.address.name`), and not at all when those keys lead to two different places in the request.
- The mock Company can hold an order's checkout link back for a number of answers (`checkoutPending`).
- The agent knows when a standing instruction approves an operation. Its tool result used to say it was waiting for the User's decision even when the check had found an instruction covering the terms, so on Print with Poppy's sandbox the agent told the User a card was coming, then the instruction approved the order. The result now names the instruction and says the agent approves on it; `poppy_discover`, like `poppy_status`, lists the Company's active instructions, read only.

## Released 12 November 2026 (`c79324a`) — 0.4 alone: 0.3 dropped

**Deployed** commit `c79324a007d5a658a339f2c1fb922aac60b73e47` as Worker version `f1958504-294f-4f7f-88da-77be1b38954f`, 100% of traffic ([public receipt](docs/evidence/deployment-2026-11-12/receipt.json)). The four sections after this one were never deployed on their own; this release carries them.

The agent, the mock Company, the validator, the interop harness and the Python Hypothesis client speak 0.4 alone ([decision 49](docs/decisions.md#49-03-dropped-the-agent-mock-validator-and-interop-speak-04-alone)). A Company that serves only 0.3 is refused at discovery as `version-unsupported`.

**On upgrade:** migration closes each open 0.3 conversation locally, with a notice; its messages and evidence are kept, and nothing is sent to the Company. A pending approval or other task begun with a 0.3 Company is held as `company_changed` for the User to review, and never replayed. A Session stored with a 0.3 declaration is not used again: the next request starts a new Session with the same account. Nothing needs to be done by hand.

- `PROTOCOL_VERSIONS` is `0.4`. Version choice, `supported_versions` and the retry after `version_unsupported` stay generic, and are tested with a hypothetical newer version.
- Conversations always send request IDs and read the four state fields; handoff, cancel and close send `{id}` and are answered with 202. `message_id_conflict` is gone, and the 0.3 status branch with it.
- Every Session request declares `Poppy-Version` and `Poppy-Extensions`; the client metadata no longer lists `extensions`, which only 0.3 read.
- Operations 3 only: an operation without `terms` is refused, and every approval carries its statement.
- Scope descriptions prefer `auth.scopes` over an OpenAPI description, and a device sign-in link is shown only on the issuer's host or `organization.domain` (0.4 4.3, 4.7; K2 and K3, which 0.3 had held back).
- The mock serves 0.4 alone: no 0.3 shapes, no `excluded-tasks.json`, `poppy:browser-sign-in` whenever it has browser join, and `version_unsupported` for a request without `Poppy-Version`. The hosted dummy Company serves 0.4 too.
- The validator checks 0.4 documents alone; a 0.3 document is `version-unsupported`.
- The Python Hypothesis client is ported to 0.4. The port found ten places where the mock departed from the 0.4 text, now fixed with regression tests ([its README](test/hypothesis/README.md#what-it-found)):
  - A refused handoff, cancel or close is not taken as accepted, so a retry is refused again and `as_of_request` never names it.
  - A handoff cancel to a parent with an open Direct Conversation is `direct_conversation_open`.
  - Handoff, cancel and close answer `wait` with a read.
  - An invitation keeps its request id, and the id's hash includes `user_requested_event_id`.
  - The User's approval of a revision whose agent approval was declined is a new approval.
  - `Poppy-Extensions` is compared and parsed as an RFC 9651 List, so a space after `;` changes nothing.
  - With `web.disabled`, the mock offers no `poppy:browser-sign-in` and serves no browser join.
  - A `web.unscoped` website gives `poppy:browser-sign-in` the account's full access.
  - The operations endpoint challenges a signed-out Session of the same User for an account's operation, instead of answering `invalid_request` ([reading](docs/readings.md#v04-endpoint-challenge)).
- A code review found four more departures, now fixed with regression tests:
  - Browser Control: a Not now, cancel or sign-out while the User's browser is starting closes that browser instead of being overwritten, and two Takes at once start one browser.
  - Browser Control: the model's clicks, page loads and approved form submissions check that the User doesn't hold the browser right before each request, not only when the action starts.
  - `poppy_close` sends the close only once a read finds the Company not working (8.12); until then the close waits as a durable intent.
  - The mock lets any signed-out Session of the same agent and User approve an operation returned signed out, and no signed-in Session (Ops 3). The Python model had the same misreading, and is fixed too.
- Operations 3 revisions: the same revision returned with only its `summary` reworded keeps the User's card and the words they were shown. Other terms under a revision already shown are refused with a notice, where they used to stop the conversation's reads. An earlier revision isn't offered once a new one arrives ([readings](docs/readings.md#v04-revision-summary)). The mock's `rewordSummary` returns a reworded revision.
- Interop pairs 0.4 implementations only, and the raw `evil-personal-agent` speaks 0.4. Print with Poppy moved to 0.4 at `ae453ed` (spenciefy/print-with-poppy#33); its adapter is pinned there, and CI runs our agent against it in its own step. At `ae453ed` five of its ten cells failed because the store read the delegation from `pap_dlg`; the pin moved to `bd1dc43`, which reads `poppy_dlg`, and all ten pass. It moved again to `20a3d56`, which writes approval amounts in whole units instead of cents (spenciefy/print-with-poppy#38), and all ten still pass. CI runs the 0.4 kit alone.
- The 0.3 pin is `retired` in `spec/upstream.json`: its snapshot, kit and ledger stay and are still checked, and its ledger links files at the last main commit before 0.4. `npm run check:spec` accepts retired pins.
- [Current verification](docs/poppy-0.4-conformance.md#current-verification) moves to a 0.4 review; the 0.3 review is kept as its record.

## Released 12 November 2026 (`c79324a`) — the agent speaks 0.4 beside 0.3 (in progress; not deployable)

The agent now speaks 0.4 beside 0.3, and chooses 0.4 from any Company that offers it ([decision 45](docs/decisions.md#45-04-spoken-on-the-branch-before-it-is-finished-and-strict-04-re-pins)). **Don't deploy this yet.** 0.4 support is unfinished: the real browser and Browser Control, among others, aren't done ([0.4 upgrade](docs/poppy-0.4-upgrade.md)). No live Company serves 0.4 yet; Print with Poppy is still on 0.3.

- `PROTOCOL_VERSIONS` is `0.3, 0.4`, and the 0.4 pin is `runtime`: since 11 November, 0.4 as published, `ed47408` (below). Build info adds `protocolRevisions` for each version; `protocolRevision` is the newest version's. The validator checks a document that names no usable version against 0.4.
- The mock Company serves 0.4 in 0.4's shape, alone or beside 0.3 through `supported_versions`, checks `Poppy-Version`, and records a version the agent declares that it never listed, or one that changes within a Session. Against it, the official 0.4 kit now passes 75 checks (83 on the bearer profile), where it stopped at `discovery.schema` before.
- Fixed: a Session started before its first request no longer restarts when that request declares its version.
- Operations 3 in 0.4 Sessions. Each approval says who approved it: `approver="user"`, `approved_at` when the User pressed the card's button, `input_type="tap"`, and the approval's own ID as `reference`, which is unique per approval and never reaches two Companies. They go in `Poppy-Approval`, in MCP `_meta`, and in a message's `extensions.operations.approval`. An operation needs `terms` and may leave out `summary`. Without one, the card shows every value in `terms` with its label. 0.3 Sessions still send version 2's approval.
- 0.4 conversation requests carry a request `id`, stored before sending and reused on retry, and a message takes its request's ID. Handoff and close send one too. The mock requires the ID, answers a retry with the same ID, path and body as it did, and gives `request_id_conflict` otherwise. Against the mock, the 0.4 kit now passes 105 checks (113 bearer, 84 issuerless). Most remaining failures are 0.4 conversation state, cancel and close.
- 0.4 conversation state: the agent reads `working`, `handoff`, `responder` and `closed`, including a stream's `working` events, and keeps `status` as the marker both versions share (`queued` while a handoff is pending). `poppy_handoff_cancel` withdraws a request for a person. Under 0.4, `poppy_close` reads first while the Company is still working and reports `closing`, and the conversation closes when a read says so.
- The mock speaks 0.4 conversations: state fields, `state` events only for `handoff`, `responder` and `closed`, POST replies with `conversation_id` alone, `handoff/cancel`, and a close that answers 202. Against it, the 0.4 kit's only findings are the DPoP prerequisite ones the 0.3 kit has. CI now runs the 0.4 kit with [reviewed findings](test/company-kit/reviewed-findings-0.4.json) beside 0.3's, and both kit steps name their version, since the script's default became 0.4 when the agent began speaking it.
- The interop grid pairs at the newest version both sides list: `pda` and its fakes declare 0.3 and 0.4, and both mocks serve 0.4 with 0.3 linked, so our pairs run at 0.4 and Print with Poppy still at 0.3. The raw `evil-personal-agent` stays at 0.3. Before this, the agent still declared 0.3 alone, so no honest cell had a version in common and the run failed with nothing run.
- The mock checks the approvals 0.4 Sessions send: a missing `approver`, `input_type` with `agent`, `approved_at` that isn't an Integer, and a malformed or reused `reference`. It returns operations only to requests that declare Operations 3. Otherwise it refuses with `extension_required` in a JSON body.
- 0.4's tasks endpoint: the agent gets the excluded tasks and the feedback endpoint for each Session, with the Session header and no token even signed in, and reuses the response only in that Session. Feedback under 0.4 goes to the endpoint it names, with the Session header and never a token. The mock serves it and records a token sent there. The mock now answers feedback with an alternative in kit runs, so both kits check its references; the 0.4 kit's only mock skips are the two version checks and `tasks.skill-index`.
- `web.disabled` under 0.4: the agent reads the website's pages but never fills or submits a form there, refuses an approved submit if the Company set it since, and `poppy_discover` points the model to the Company Agent and APIs. The mock can set it, and records a form sent to such a website.
- `extension_required` in a 0.4 JSON body names the extension for the model and the User at MCP servers and protocol endpoints too, not only OpenAPI operations. The mock's MCP server sends it when configured to require an extension.
- 0.4 website pages fetched without a browser carry the Session header where the Company lists no `browser_session_endpoint`: signed out even in a signed-in Session, with the declared versions and the operator signature, on `organization.domain` only, and not on a redirect that leaves it. A page that refuses the header with `invalid_session` is fetched once more without it; a form isn't sent again. Where the Company lists `browser_session_endpoint`, the fetch browser joins as before and sends none, and 0.3 pages never carry it. The mock verifies a page's header and records one sent to another host, beside a token, or in a 0.3 request.
- Operations 3 approvals hold across Sessions of the same agent and User with the same account: an approval whose Session the Company ended is sent in the new one, instead of failing. Signed-out approvals stay signed out, a sign-out still voids an approval, and 0.3 approvals stay in their Session.
- After `version_unsupported` the agent fetches `poppy.json` afresh and chooses again. An API call without an approval is sent once more in a new Session under the new choice; a conversation message or an approved request isn't, and the model is told nothing was handled.
- The mock publishes a skill index in its 0.4 tasks response: one `SKILL.md`, by a reference relative to `tasks.endpoint`, with its digest. It records an artifact fetched with a token or Session header. The 0.4 kit's `tasks.skill-index` now passes, so its only mock skips are the two version checks. The agent ignores the index, which 9.4 allows ([decision 46](docs/decisions.md#46-the-agent-ignores-a-companys-skill-index)).
- 0.4 messages the agent writes carry `as_of_cursor`, the last cursor it handled. A Company Agent reply's `as_of_request` tells the model, as a hint, whether the reply covers its latest message, and `poppy_message` returns the message's ID. The mock sends `as_of_request` and checks `as_of_cursor`.
- A conversation keeps the versions it started in. After a Company moves to 0.4 while still serving 0.3, a 0.3 conversation continues in a 0.3 Session of its own, signed in to the same account, and other work stays in 0.4. A conversation whose versions the Company no longer serves is closed, and the model is told to start a new one.
- Fixed: a message to a 0.3 conversation that a read had already moved to its own Session (`main@0.3`) was refused as belonging to another Session.
- The model, Activity and the protocol log see a 0.4 conversation's four state fields (`closed`, `working`, `handoff`, `responder`) as the Company sent them, rather than a status derived from them.
- `poppy:browser-sign-in` (0.4 6): the agent's browser joins signed in only when the sign-in includes it, and otherwise, or after `insufficient_scope`, joins signed out with the same code and tells the model how to sign the website in. The scope is never requested from a Company without browser join, and `web.unscoped` is shown to the model and the User before it is.
- Standing instructions and agent approvals (Operations 5). On the Companies page, the User can write instructions for a 0.4 Company, such as "any exchange with a price difference of at most 100.00 USD", optionally for one account and with a limit over a period. When the Company returns an operation, a deterministic check approves it as the agent (`approver="agent"`, no `input_type`) only if every condition holds on its `terms`, the limit has room, and the Session holds no scope that can make changes that can't be undone. Anything else goes to the User's card, as does any later approval of the same operation. Withdrawing an instruction stops what it approved but hasn't sent. Activity names the instruction behind each agent approval, and the Companies page lists what each one approved. The model can read instructions in `poppy_status` but has no way to write them. New tables `poppy_instructions` and `poppy_instruction_spend`, and `approver` and `instruction_id` on approvals, come by migration.
- The 0.4 pin moves to 11 November: upstream published 0.4 on 10 November as the 1.0 release candidate. The [snapshot](spec/draft-0.4-retrieved-2026-11-11/README.md) and [kit](spec/company-kit-2026-11-11/README.md) match upstream `ed47408`; the 10 November pin stays in `spec/`. The ledger has 44 entries. The kit's results against the mock are unchanged. `scripts/spec-snapshot.mjs` now recognises a published version's wording.
- A Company can decline an approval (Operations 6). The agent reads `approval_declined` from an API, an MCP tool's error result or a later Company message, settles the card as refused, never sends the approval again, and tells the model not to retry. The Company's `reason` and `alternative` are shown as its own words. The mock can decline, and records a declined approval sent again, an agent approval after a decline, and an agent approval of a revision that answered the agent's own approval.
- Under 0.4 the agent also uses the scopes listed in the domain's protected resource metadata, and the validator's 0.4 profile accepts them there. The fetch browser keeps a cookie whose `Domain` is the Company's own domain, so a browser-session endpoint on `accounts.example.com` can sign in pages on `www.example.com`; any other `Domain` still stays host-only.
- When a sign-in grants fewer scopes than asked, the model is told the Company may not grant them to this User, and not to send the User to sign in again just for them. The mock's consent page names the agent asking to connect and says to continue only if the User asked. A test shows that a Direct Sign-In link forwarded to someone else gives nobody tokens (0.4 10.8).
- Website operations (Operations 4, 6, 7). When the User approves a form submit and a joined browser's website answers with `Poppy-Operation`, the agent fetches the operation at the Company's operations endpoint and shows its exact terms on a card. A standing instruction may approve them instead. The approval goes to the endpoint, never through the browser, and the browser then repeats exactly the approved submission. A repeat that fails or returns a new reference is looked up before anything else, and a decline at the endpoint is shown and never resent. The reference is taken only from the final response's own header, never shown to the model, and only when it names that browser's Session. On a scoped website `poppy:browser-sign-in` no longer stops a standing instruction, since it allows nothing beyond the other scopes. The mock's exchange form returns operations to a joined browser, and it records a reference the website never returned, `Poppy-Approval` on a browser request, and a website's operation approved elsewhere.
- A new 0.4 snapshot is strict, as any revision change is: the agent retires a 0.4 Company's open conversations and holds its pending approvals.
- Browser Control 1 (0.4; [decision 47](docs/decisions.md#47-a-browser-for-the-user-alone-the-agent-keeps-the-fetch-browser)). Pages show the model the steps a Company marks for the User, and the agent never takes one: no marked link, field or form, nor a form whose button is marked. Instead a card offers the User control. "Take control" opens a Browser Run browser for the same Session at that page, where `navigator.poppy.controller` reads `"user"` on the Company's hosts, and the User drives it through a live view link sent only to their page. The model's browser actions are refused until the User hands back or cancels; then the browser closes, keeping nothing, and the model opens the page again before acting. Six browsers an hour; a browser closes after 30 minutes with the User still in control. The agent declares `browser-control` only where the Company lists it beside browser join and Browser Run is on; without it, a marked step is left to the User on the website. New table `poppy_handovers`; the privacy page describes the browser. The mock can mark its return form (`browserControl`) and records a marked form posted from a declaring Session without `"user"`. Tested against a fake browser only, so it ships off: `BROWSER_CONTROL` (committed `off`) turns it on, with `BROWSER_RUN` on too ([decision 48](docs/decisions.md#48-browser-control-ships-off)).

- The validator has a Draft 0.4 profile beside 0.3's. It checks extensions as lists of version entries, `tasks.endpoint` and the members that moved there, `web.disabled` and `web.unscoped`, website operations and Browser Control with browser join, `poppy:browser-sign-in` in `scopes_supported`, and warns when a Company offers Device Sign-In but not Direct. Messages for rules 0.4 kept from 0.3 link to the 0.4 pages.
- `validateCompany(fetcher, domain, { versions })` chooses the newest version the caller speaks from poppy.json and its `supported_versions`, as the agent will (3.4). A linked document must be on the same host and is never fetched through a redirect; one that names another version, lists `supported_versions` or names another domain is reported. Without `versions` it chooses among every version the validator has a profile for.
- Discovery chooses its version through `validateCompany`, with the versions the agent speaks, so a Company whose poppy.json is 0.4 and links a 0.3 document is used at 0.3, and one with no 0.3 document is refused. From a 0.4 document it reads extension version lists, `tasks.endpoint`, `web.disabled`, `web.unscoped` and the Operations 3 endpoint, and keeps a model's API calls off the tasks and operations endpoints. `SUPPORTED_EXTENSIONS` is keyed by protocol version.
- 0.4's `version_unsupported`, `version_mismatch` and `request_id_conflict` are known error codes. A message refused with `request_id_conflict` is reported as the agent's bug, like `message_id_conflict`; one refused with `version_mismatch` tells the model the conversation can't continue, and keeps it open for reads.
- A Session keeps what it declared (`poppy_sessions.declared`, added by migration). Under 0.4 its requests carry `Poppy-Version` and `Poppy-Extensions`, and a Company document that calls for other values starts a new Session, keeping the account, before anything is sent. 0.3 requests are unchanged.
- Conversations keep the protocol version and extensions they started in, and 0.4's `working` and `handoff`, in new `poppy_conversations` columns. The migration only adds columns: open conversations stay open, as 0.3 conversations.
- The kit schemas judge each request the agent sends by the version it declares, and the client metadata by both kits.
- The new profile agrees with the 10 November kit's `check --file` wherever both check. The kit's offline check doesn't check website operations or Browser Control without join, members moved to `tasks`, or `supported_versions` on another host; the pinned text requires each, so the validator keeps them.

## Released 12 November 2026 (`c79324a`) — the 0.4 pin moves to 10 November: Operations 3, Browser Control, and Session headers on fetched pages

Nothing changes on the wire: the agent still speaks 0.3 alone.

- The 0.4 draft is pinned from the [10 November 2026 snapshot](spec/draft-0.4-retrieved-2026-11-10/README.md) and the [official kit](spec/company-kit-2026-11-10/README.md) downloaded from the protocol site the same day, both matching upstream [`a2f16ec`](https://github.com/personal-agent-protocol/personal-agent-protocol/commit/a2f16ec4c38e111289c12d7fbd8fec57b8aba06e). The 9 November pin stays in `spec/` as a record.
- Upstream added four changelog entries, now in the [ledger](docs/poppy-0.4-upgrade.md) with 38 dispositions. 0.4 uses Operations version 3, which adds a required `approver`, optional agent approvals and a `reference`, and makes `terms` required and `summary` optional. Plan item O3 sends only user approvals. Browser Control version 1 isn't declared, because the fetch browser has no window to hand to the User. Website pages fetched without a browser carry a signed-out Session header under 0.4 (W4).
- The new kit's validator has the same 132 checks: `operations.not-returned` became `extensions.not-returned`. Against the mock it gives the same baseline as the 9 November kit on all four profiles: 11 pass, 1 fails (`discovery.schema`) and 120 are skipped.
- The official kit now checks our agent too. After every Workers test, the JSON bodies, Session JWTs, delegations, approvals and client metadata the agent sent the mock are checked against the pinned 0.3 kit's own schemas and validator (`test/kit-schemas.ts`). The current suite passes it unchanged.
- The snapshot has no home-page walkthroughs: `scripts/spec-snapshot.mjs` can't read the site's new bundle. They are examples, not requirements.

## Released 12 November 2026 (`c79324a`) — exact protected resource metadata, and a DPoP key per User ID

Two rules from the 0.4 draft that 0.3 also allows ([0.4 upgrade](docs/poppy-0.4-upgrade.md), H1 and H2).

- Protected resource metadata counts only when its `resource` is exactly the service it was fetched for (RFC 9728 3.3): the URL derived from an OpenAPI server or conversation endpoint, a `resource_metadata` challenge's URL, and an MCP server's URL. Metadata naming a parent, a sibling, another case, a trailing slash or a query is treated as absent at the derived URL, and refused after a challenge, so a service can no longer steer the agent into asking for a token for another resource. MCP no longer falls back to the root `/.well-known/oauth-protected-resource`, whose `resource` can't be a server with a path. A Company that relied on either looser match now gets the Company's own token at that service, or, for MCP, an error that it publishes no metadata.
- DPoP keys are held by issuer and User ID (0.4, 4.5). Keys stay in memory, so nothing stored changes.
- The mock records `resource.unverified-target` for a token request naming a resource that no metadata at its own derived URL names. New configurations: `mismatchedApiResourceMetadata` and `mcpPrmAtRootOnly`.

## Released 12 November 2026 (`c79324a`) — the Poppy 0.4 draft, pinned beside 0.3

Nothing changes on the wire: the agent still speaks 0.3 alone.

- The 0.4 draft is pinned from the [9 November 2026 snapshot](spec/draft-0.4-retrieved-2026-11-09/README.md) and the [official kit](spec/company-kit-2026-11-09/README.md) downloaded the same day, both matching upstream [`b2569c5`](https://github.com/personal-agent-protocol/personal-agent-protocol/commit/b2569c552d100922e7d60829d33a0fc50d88e822). [Decision 43](docs/decisions.md#43-03-beside-04-both-versions-website-operations-and-approvals-across-sessions) records the choice to support both versions, and the [0.4 upgrade](docs/poppy-0.4-upgrade.md) the work, its order, and a ledger of all 34 changelog entries.
- `spec/upstream.json` lists one pin per version. `npm run check:spec` verifies each pin, its kit and its ledger, and that the runtime pins match the versions the agent speaks. `npm run spec:drift` checks only a published version's own pages and changelog entry titles, and every page of a draft.
- `node scripts/check-company-kit.mjs --protocol 0.4` runs the 0.4 kit against the mock. Its first run stops at `discovery.schema`, because the mock still lists each extension as an object rather than the versions it serves.

## Released 6 November 2026 (`0539f98`) — explicit task access and personal data controls

**Deployed** commit `0539f98` as Worker version `1696070b-d8f2-4c80-adb8-33d643878d43` ([public receipt](docs/evidence/deployment-2026-11-06/receipt.json)).

- Company recipients and photo-upload permissions are explicit selections in the composer, durably bound to each admitted message. The Company list stays selected for later messages, across reloads and devices, until you change it; photo permissions last for one message. Prose names, negations, filenames and Company replies grant no access. An upload without an explicit file-and-destination selection retains its disclosure card. Legacy inferred grants are withdrawn; unfinished tasks need a fresh message and old tabs must reload.
- Scheduled tasks retain the selections from the message that created them; later chats cannot supply their permissions. Older Company tasks need to be cancelled and set again. Failed-message and photo retries open in the composer for review and fresh selections. Stop is rechecked before a prepared Company message is dispatched.
- Settings can stream a local-data export without stored credentials and request agent deletion. The export holds only what it explicitly lists. Deletion stops work, revokes Company tokens, erases local storage and invalidates older browser sessions. A Company that won't accept revocation can't hold your data: Settings lists it and why, and you can retry, keep your agent, or delete anyway, which destroys the agent's only copy of that credential. Interrupted deletion has a durable retry. Provider/Company copies and shared operator accounting are outside local erasure.
- Onboarding describes Company-driven exact-terms approval. Memory controls say what they delete and describe credential checks as best effort. Private photos are no-store and logout clears the browser cache.
- `apis.ts` and `poppy-ui.tsx` are stable entry points over modules separated by parsing, validation, transport, durable dispatch and interface responsibility. [Implementation boundaries](docs/architecture.md) describe ownership.
- The sign-in page shows its generic failure message for an unknown `?signin_error=` code; an inherited name such as `__proto__` used to break the page. The Worker and the page share one list of codes (`src/sign-in-errors.ts`).
- Public build provenance and `npm run check:live` support read-only release checks. Current protocol guides identify the 3 November pin. [Key rotation](docs/key-rotation.md) records operational steps and recovery limits.

## Released 4 November 2026 (`f7fac68`) — Poppy 0.3, the 3 November text

**Deployed** commit `f7fac68` ([public receipt](docs/evidence/deployment-2026-11-04/receipt.json)), with the next section. The 29 October Company diagnostics ran on `4c92a2d`, which had the next section only.

Protocol baseline: **0.3 as retrieved on 3 November 2026**, matching upstream commit [`7205250`](https://github.com/personal-agent-protocol/personal-agent-protocol/commit/7205250c6fb7d4a181707898fa418911ccbcb163) ([snapshot](spec/draft-0.3-retrieved-2026-11-03/README.md), [upstream changelog](https://personalagentprotocol.org/docs/changelog)). Operations **v2**, Mediated Sign-In **v1**. The [ledger](docs/poppy-0.3-upgrade.md) gives each of the changelog's 79 entries a disposition.

### Breaking

- Session JWTs carry their delegation in `poppy_dlg`, typed `poppy-delegation+jwt`, in place of `pap_dlg` and `pap-delegation+jwt`. A Company still on the 29 October text refuses them with `invalid_session` until it moves to the current text.
- `session_ended` starts a new Session once. `invalid_session` is no longer retried with a new Session; it reaches the tool or job as an error.
- In conversations, an approval goes in `extensions.operations.approval`, and a Company Agent's operation is read from `extensions.operations.operation`. Operations at the old top-level `operation` field are ignored. A message intent stored by an earlier build keeps the old `approval` field; restate any unsent approval.

### Added

- Companies without an OAuth issuer. A 404 for `/.well-known/oauth-protected-resource`, or metadata without authorization servers, means signed-out only, identified by `https://{organization.domain}`. Their APIs (MCP included, without server metadata), conversations, feedback and browser join work signed out, and sign-in is refused before anything is sent. The validator reports this as information (`prm-no-issuer`), not a MUST failure, and refuses sign-in offered without an issuer (`issuer-required`).
- `auth.disabled`: no sign-in at a Company whose issuer serves other clients. The validator refuses it together with Mediated Sign-In or `signed_in` access.
- Validator support for `organization.logo_uri`, `skill_index`, the `access` hint and the `links`, `disclosures` and `ucp` extension names.
- Mock checks and fixtures: `message.extension-unlisted`; `issuerless`, `authDisabled` and `omitScopesSupported` configurations.

- Web Bot Auth operator signatures (5.3) with the optional `POPPY_OPERATOR_KEY`, and a key directory at `/.well-known/http-message-signatures-directory`.
- Company-first Direct Conversations: accepting an invitation names its `user_requested` event, and the User can let the Company speak first.
- Company logos on the Companies page, fetched by the agent and served from `/api/companies/<domain>/logo`.
- A sign-in type a Company refuses with `unauthorized_client` is remembered for an hour, and the Session continues signed out.
- When a domain's Company identifier changes, accounts held under the old one are signed out and the User is told.
- The official Company kit is re-pinned to the 3 November download, matching upstream `7205250`.
- MCP 2026-07-28 beside 2025-06-18 (7; [#47](https://github.com/adewale/pda/issues/47)). A server that speaks only 2026-07-28 can now be used: requests carry the version and client metadata in `_meta` and its mirrored headers, with no `initialize` or `Mcp-Session-Id`. The client learns each server's era with a `server/discover` probe and falls back to `initialize` on the binding's legacy signal. A `tools/call` is never sent again by that negotiation ([readings](docs/readings.md#mcp-lifecycle)).
- The mock's MCP server speaks 2025-06-18, 2026-07-28 or both (`mcpVersions`), each enforcing its version's wire rules: `mcp.legacy-session`, `mcp.legacy-version-header`, `mcp.legacy-initialized`, and `mcp.modern-meta`, `-client-info`, `-version-header`, `-method-header`, `-name-header`, `-param-header` and `-session-id`. Its `state().mcp` lists every JSON-RPC message with the lifecycle it was served under.

### Changed

- Three rules where PDA had been stricter than 0.3 are relaxed. A server that a listed OpenAPI description names is a Session destination on any public HTTPS host. An MCP server's metadata is required only before requesting a token for it. Web alternatives keep HTTPS links on any host.
- The mock keeps idempotency records for the agent, the User and any account rather than the Session.
- An approval message stored by an earlier build with the top-level `approval` field is refused before sending.
- `scopes_supported` is recommended, not required (`scopes-supported-missing`, a warning). Direct and Device Sign-In may request scopes the Company documents in `auth.scopes` or an OpenAPI description, even when they're absent from it.
- Signing in again for more access requests the account's existing scopes along with the new ones.
- Domains sharing an issuer are no longer refused when their `auth` objects differ.
- The mock follows 8.2's conversation ownership (the `client_id`, the User ID, and the account once used) and 8.10's `invalid_request` for a Direct Conversation as parent.
- Readings: a 404 alone doesn't replace an issuer the agent already knew; issues 11 and 21 are settled upstream.
- An MCP server PDA hasn't seen before now gets a `server/discover` probe first. A 2025-06-18 server answers it with a 400, then gets `initialize` as before; the protocol log shows that 400. The mock's default 2025-06-18 server now refuses a request without the session `initialize` opened.

### Migration and rollback

- Nothing to migrate in storage. A Company without an issuer is keyed by `https://{domain}`, a new identifier with its own User IDs and Sessions. Discovery caches refresh on their own.
- Optional: set `POPPY_OPERATOR_KEY` (`node scripts/poppy-secrets.mjs operator-key`) to send operator signatures. `wrangler.jsonc` routes the key directory to the Worker.
- Rolling back to a build from before this change speaks the 29 October names, which Companies on the current text refuse. Reconcile any in-flight conversation approvals first.

### Validation

- Offline, on 3 November:
  - Passing: `npm run typecheck`, `check:spec`, `check:docs` and `test:tooling`.
  - The five Vitest projects: 1,447, 3, 272, 430 and 196 tests passing, after one interop expectation was updated for 9.2's web alternatives.
  - `npm run test:hypothesis`: 22 passing. A new machine covers a Company with no issuer, and the Python client signs with its own operator key.
  - `npm run check:approval-crashes`: every process-kill case passing.
  - The hosted dummy Company security check: no strict violations or warnings.
  - The re-pinned official Company kit, reviewed and DPoP-capable: only the documented findings and skips. That includes a new profile with no issuer: 91 checks passing, none failing or warning, 30 OAuth checks skipped.
- Not run: the Docker interop grid, the browser journeys and any live Company. Operator signatures haven't been checked against a real edge.
- Offline, on 4 November, for MCP 2026-07-28:
  - Passing: `npm run typecheck`, `check:spec` and `check:docs`.
  - The five Vitest projects: 1,538 (1 skipped), 3, 273, 431 and 196 tests passing.
  - `npm run test:hypothesis`: 22 passing. The independent Python client now speaks 2026-07-28 too, written from the MCP text, and each example's mock speaks 2025-06-18, 2026-07-28 or both.
  - The official Company kit, with and without DPoP, `--reviewed-findings`: only the documented findings and skips.
  - `npm run check:approval-crashes`: every process-kill case passing.
  - The Docker interop grid, honest lane: four agents × both mocks, 254 passing, 34 failing (all the sloppy agent's documented mistakes), 128 unsupported, no errors. `pda` passes all 72 of its supported cells, MCP's AM and ML included. The three security commands, with `--require-supported`: 8, 8 and 16 cells passing.
  - `scripts/app-smoke.mjs --approval-journey --photo-journey` in Chromium: every check passing, including the OpenAPI and MCP approval journeys and both photo journeys, with no uncaught browser errors.
  - Not run: any live Company, and the print-with-poppy peer, whose latest commit (`b340741`) still requires `pap_dlg`. No interop peer or live Company speaks 2026-07-28 yet.

## Released 4 November 2026 (`f7fac68`) — Poppy 0.3 alone

Protocol baseline: **0.3, the text retrieved on 29 October 2026** ([snapshot](spec/draft-0.3-retrieved-2026-10-29/README.md); `spec/upstream.json` pins its hashes; the restored browser rule has no upstream commit yet). Operations **v2**, Mediated Sign-In **v1**. 0.1 and 0.2 are no longer spoken ([decision 37](docs/decisions.md#37-03-alone-what-dropping-01-and-02-overturns-and-settles)).

### Breaking

- A Company whose `poppy.json` declares 0.1 or 0.2 is refused before its issuer is used, and can't be used until it moves to 0.3; an agent's accounts there go unused, and aren't revoked. Print with Poppy moved on 28 October (`b340741`, and printwithpoppy.com declares 0.3).
- The client metadata document is `/poppy/client.json` again, listing Operations 2; `/poppy/0.3/client.json` is gone. A Company that allowlisted it sees a new `client_id`, and the User signs in again.
- Operations 1 is gone: proposals, confirm and cancel, tracking, standing permissions, the `poppy_operation` tool and its card. A migration drops `poppy_operations`, `poppy_proposals` and `poppy_permissions`. A Company's terms use one exact-revision approval card; there is no preliminary API-write card.
- Sign-in asks for the Company's own scopes; `poppy:read` and `poppy:write` are gone.

### Added

- Approval dispatch verification uses actual process-group SIGKILL with a surviving Company request/effect ledger at four boundaries, for OpenAPI and MCP. It exposed a lost completion notification; approvals now persist a per-decision notification and retry its stable ID/text after restart without resending the action.
- Eight concurrent two-Company/two-User callback attacks check issuer, state and code combinations, then valid sign-ins and API reads.
- A separately patched copy of the official Company kit sends valid DPoP token proofs. Its assertion probes pass, with 18 independent positive/denial controls; original pinned verdicts remain unchanged.
- The manual 29 October spec refresh restores the explicit agent-controlled-browser MUST. PDA already uses its own browser; direct privacy/isolation evidence covers the restored rule.

- `poppy_feedback`: tells a Company about a task the User couldn't do there, once per task, never one it lists as excluded, and passes on another way to do it when the Company answers with one (9.3). `poppy_discover` now lists the tasks a Company leaves out of the protocol (9.1) and describes its scopes from its OpenAPI descriptions and `scope_hints`.
- Approval cards check the Company's terms against the request and the summary, and say what differs (Ops 5).
- A requirement ledger for 0.3: `spec/requirements-0.3.json` gives each of the changelog's 43 entries a disposition, and `npm run check:spec` holds it to the changelog.
- A mock check that no Session header reaches an OAuth endpoint (`session-jwt.oauth-endpoint`, 5.2).
- Four issues found while implementing, in [poppy-0.3-issues.md](docs/poppy-0.3-issues.md#found-while-implementing).
- The Python Hypothesis client and its five state machines speak 0.3: the Session header, refresh tokens, Operations 2, the browser join and MCP with its own token ([its README](test/hypothesis/README.md)).
- The interop grid's first run at 0.3 (29 October): our four agent profiles against `lenient-company`, `strict-company` and `evil-company`, every failure the sloppy agent's by design ([results](docs/interop-results/README.md)).
- print-with-poppy's adapter, back at `b340741`, the first other project on the 28 October text, and `print-with-poppy-live` for discovery at printwithpoppy.com. Its first run at 0.3: our three honest agents pass all ten scenarios it claims, the photo upload and its order (OU) among them, and the sloppy agent fails only its known `aud` ([results](docs/interop-results/README.md#print-with-poppy-at-03)). Its build stage starts from the full `node:22-bookworm` image, so the build installs no Debian packages.
- The first live 0.3 run: discovery (D) at printwithpoppy.com passes from our agent's container, and the validator finds it valid ([results](docs/interop-results/README.md#live-printwithpoppycom-29-october)).
- A trace check, `one_session`, that every resource request in a cell carries the Session header with one `sid`, and none reaches an OAuth endpoint (5.2).
- The interop agent reads pages in Node with `html-rewriter-wasm` (lol-html, as Workers' `HTMLRewriter`), so browsing scenarios see the page the Company served.
- An ecosystem refresh for 29 October: who implements the 28 October text, and dated public discovery results ([ecosystem.md](docs/ecosystem.md), [evidence](docs/evidence/ecosystem-2026-10-29/README.md)).

### Changed

- Restore retired-source links at immutable revisions, use a current adapter in the maintainer guide, and record the 1 November public deployment preflight with authenticated checks still blocked on access.

- Contributor guidance routes by subsystem; current verification, deployment state and backlog each have one source. Dated research is frozen at immutable revisions, and plugin proposals no longer carry copied grid statistics.
- Documentation evidence links use stable files instead of test titles. `check:docs` no longer starts Vitest; `npm test` no longer creates discovery reports. `test:tooling` checks the lightweight scripts.
- CI keeps full checks on main and selects runtime/specialist PR checks by changed inputs; documentation-only PRs keep lightweight required checks. No runtime safety assertions were removed.

- A photo selected for the User's task can upload to that task's Company without another permission click; the print journey asks once for the Company's order terms. Unselected saved photos still need disclosure consent. Company content cannot supply file selection or add recipients through filenames, email domains or URL queries. Uploads retain their first routing decision and durable outcome across replay ([decision 39](docs/decisions.md#39-a-requested-photo-upload-does-not-need-a-second-permission-click)).
- The privacy policy now describes task-authorized uploads, model image previews, operator access, provider/account-dependent processing, separate diagnostic retention and what local deletion does not erase. [The review](docs/history/privacy-review.md) records the remaining deletion, memory and retention UX problems without claiming they are fixed.
- Task API requests and MCP calls now run before the Company asks for approval of its exact terms. The preliminary per-write card is removed; unselected photos still need disclosure consent and website forms still need approval. This replaces decisions 36/37's blanket confirmation policy ([decision 38](docs/decisions.md#38-task-requests-use-the-companys-approval-boundary)).

### Fixed

- A late model-provider 401 no longer invalidates a replacement key. Calls bind the credential and workspace to a private saved-key generation; existing keys acquire a generation through an additive SQLite column.
- The validator refuses missing or malformed EC/RSA public key material and algorithm-family mismatches. Operation expiries reject impossible calendar dates and clock values instead of accepting JavaScript's date rollover.
- The ecosystem's revisions link targets the rendered implementation table. Documentation checks cover local files and anchors, and the current guides describe Operations 2, soft demo spending limits and the active specification snapshot.
- Pending Company terms no longer wake the model to recreate the request. Fresh calls reuse matching pending terms, and tool replay returns the recorded outcome without another write. Internal dispatch records stay out of approval cards, including after reconciliation and receipt expiry.
- Approved API/MCP results are kept whole instead of cut at 2,000 characters. Successful result URL/link fields are delivered directly as HTTPS links with their destinations labelled, including signed query strings. Links in operation summaries remain inert. The reported live checkout link's exact failure is not established by diagnostics that omit bodies and URLs.
- Every coalesced task call retains its durable identity after settlement, decline and revisions. Fresh attempts get immutable decision IDs; late clicks cannot approve them. Returned terms keep the transport's authority, and committed pending terms are republished after interrupted card delivery. A changed MCP read-only annotation cannot bypass a stored result.
- Approval storage is version 3 only: no old two-card flow, migration or missing-authority defaults. Older pending forms are refused and must be requested afresh; uncertain historical outcomes remain held.
- Activity exports diagnostics by action, retaining safe event copies separately from general pruning (50 flows, 200 events/256 KiB each). Closed link-rejection reasons and client-reported source/anchor equality are counts only; no URL values or hashes enter reports. Shared unit context and missing pruned history are disclosed.
- Turn diagnostics wait for in-flight tools before emitting, without blocking later runs. A deterministic failing reproduction established this lifetime race; it does not establish the cause of the earlier CI foreign-text assertion.
- Crash verification now has 16 actual process-group SIGKILL cases, including initial dispatch, interrupted terms publication, real Pi MCP result settlement and an unsafe replay negative control.
- A delayed refresh or retry response can no longer overwrite newer sign-in access, undo sign-out or restart a newer Session. Browser cookies and saved forms are invalidated when consent scopes or the account family change.
- Approval receipt failures preserve completed Company outcomes. Reconciliation and batch notifications keep their ID/text across failure and restart, and a batch acknowledges only decisions it actually claimed.
- Conversation streams handle CRLF split across chunks, bound individual events and unfinished text, cancel cleanly and release read timers. Concurrent feedback reports no longer duplicate a task or combine different Users in the mock's repetition oracle.
- Incompatible conversations retire locally after an upgrade instead of running failing read jobs indefinitely. History and pending-message evidence remain, and Activity explicitly retains an unknown remote outcome.
- The separately patched kit follows replacement DPoP nonces and signs fresh retry proofs. [Final adversarial audit, counterexamples and verification](docs/evidence/pr-36-final-audit/README.md).

- Remaining 0.3 conformance gaps: Company-wide holds and User reconciliation for uncertain actions, MCP cache invalidation after withdrawal or scope changes, safe metadata recovery after `invalid_token`, and conservative missing scope hints. Verification now includes endpoint redirect controls, model-boundary guards and direct User alternatives, API/MCP lifecycle cases, restored 0.3 security lanes in CI and actual Chromium approval/recovery journeys. The [conformance review](docs/poppy-0.3-conformance.md) lists the fixes and keeps live and language-model limits explicit.
- The PR 36 audit's nine findings: withdrawn conversation and browser approvals, account changes during browser join, interrupted legacy sign-ins, invisible Operations 1 cards, Company-dependent metadata and task caches, service metadata paths ending in `/`, Session JWT leak checks and tool steps left waiting after the Company's terms were decided. Sign-out now persists a local authority counter, so signing back into the same account cannot revive an old approval or browser context. [Fixes and regression evidence](docs/evidence/pr-36-audit/README.md).
- The protocol log called token-endpoint requests "Session header"; they carry our client assertion.
- Signing out withdraws its Sessions' pending approvals at once, not at the next token refresh.
- `extension_required` names the extension the Company asks for.
- The mock Company left out a scope a sign-in type can't grant instead of refusing it, when the issuer lists it (4.7, RFC 6749 3.3), and names the granted scope whenever it differs from the request, even where it usually omits it (RFC 6749 5.1). The Hypothesis port found both.
- The live lane's notice without an identity named 0.1's scenarios and error: at 0.3 a Company refuses S0, CL and ML's Session header with `invalid_session`, and only a sign-in with `invalid_client`.
- CI's interop job ran no cell at all after the move to 0.3: the mock's adapter still declared 0.1, so every cell was refused at version negotiation and the run passed. The adapter declares the version we speak, and a run in which no cell passes or fails now fails.
- One agent's OpenAPI descriptions and task coverage were cached per process, so a second agent in the same process (the interop image, the Durable Object's isolate) could use the first one's. Each cache is now per client.
- The interop checks require `conversation_id` on every conversation read (8.5).
- Scenarios S0, CM, N and XN exercised nothing at 0.3, since a signed-out request no longer starts a Session at the token endpoint; each now makes the request its requirement is about. Every scenario's requirements cite 0.3's sections.

### Removed

- Every interop peer, vector and lane that spoke 0.1 or 0.2, with `lenient-company-v02`, the official validator's lanes (`npm run interop:official`, `npm run interop:flaws`) and the adversarial agent, which waits for a 0.3 port. [interop-spec §14](docs/interop-spec.md#14-retired-with-01-and-02) lists each with its last pin.
- 0.1 and 0.2 error codes from the client's list: `account_mismatch`, `operation_not_found`, `sign_in_required`, `terms_changed` and `user_approval_required`. `rate_limited` stays as our own agent code.
- NREP, the replayed token request, from the mock's manifest: it replayed 0.2's Session request, and waits for a 0.3 rewrite.

## Earlier — Poppy 0.1 and draft 0.2

Protocol baseline: **0.2, upstream revision 19 October 2026**, commit [`39b35bd`](https://github.com/personal-agent-protocol/personal-agent-protocol/tree/39b35bdf240fc07f157d6ca4e29b5a41d4b36b5d), Operations **v1**. [Local specification and official changelog](spec/draft-0.2-2026-10-19/README.md). [Upstream changelog](https://personalagentprotocol.org/docs/changelog#v0-2). Draft 0.2 is still in progress; this entry targets that exact revision.

### Breaking Changes

- Unknown pre-1.0 versions are refused before issuer metadata or credentials are used. Older PDA treated every `0.x` as compatible. Declared **0.1 remains supported** by its existing rules.
- Invalid explicit validator protocol contexts are errors, rather than silently selecting a different version. Versionless client-metadata validation retains its 0.1 default.
- A model cannot expand a task to another Company after reading Company or tool content unless the User's own task names that domain. A new task with no named domain can choose its first Company; later additions require the User to name them. This also prevents a Company from starting sign-in at another Company.
- Pending work is bound to its original Company domain and profile. Ambiguous older work, or work whose issuer or wire version changed, is held for reconciliation. It is not silently replayed with different endpoints.

### Added

- **Draft 0.3, as upstream rewrote it on 28 October**, beside 0.2 and 0.1, on branch `poppy-0.3` ([snapshot](spec/draft-0.3-retrieved-2026-10-28/README.md), [plan and status](https://github.com/adewale/pda/blob/455b3b90e547c23534155b9323398cc642d0a050/docs/poppy-0.3-plan.md#then-03-as-rewritten-on-28-october)). A Company whose `poppy.json` says `"0.3"` is discovered through its domain's protected resource metadata, and every request to it carries a `Poppy-Session` JWT signed with a delegated key, one per User ID. Accounts use plain OAuth refresh and access tokens, with DPoP only when the issuer asks for it. The browser joins a Session by authorizing the page's code in our own request. Operations 2 puts the Company's terms on an approval card and sends the same request again with `Poppy-Approval`, MCP `_meta` or a message's `approval`. Mediated Sign-In is a token-endpoint grant, and messages carry `author`. The validator has a `Draft 0.3` profile with 12 new messages; the mock Company speaks 0.3 and checks 51 of its rules. A 0.3 Company sees its own client_id, `/poppy/0.3/client.json`, which lists Operations 2 ([decision 36](docs/decisions.md#36-draft-03-beside-02-a-client_id-per-version-our-card-before-the-companys-terms-and-sessions-that-outlive-sign-out)). Not yet in the interop grid; 0.3 isn't published, so this follows an in-progress text.
- Three snapshots of Personal Agent Protocol draft 0.3 as the site served it, at [01:47](spec/draft-0.3-retrieved-2026-10-25/README.md) and [06:13 UTC](spec/draft-0.3-retrieved-2026-10-25T0613Z/README.md) on 25 October and [18:34 UTC](spec/draft-0.3-retrieved-2026-10-26/README.md) on 26 October, since it kept changing, what it changes here ([docs/poppy-0.3-upgrade.md](docs/poppy-0.3-upgrade.md)), a plan to keep up with weekly versions, starting with 0.3 and dropping 0.1 ([docs/poppy-0.3-plan.md](https://github.com/adewale/pda/blob/455b3b90e547c23534155b9323398cc642d0a050/docs/poppy-0.3-plan.md)), every open problem in one list ([docs/poppy-0.3-issues.md](docs/poppy-0.3-issues.md)) and a review of its text ([docs/history/spec-issues-0.3.md](docs/history/spec-issues-0.3.md)). At the time, nothing of 0.3 was implemented; the protocol baseline stays 0.2. 0.2 was published and frozen on 24 October with the same text as the pinned revision.
- A 28 October ecosystem refresh: 23 checked repository heads, six new source candidates and 33 dated public discovery results. Six unsupported 0.3 declarations are distinguished from invalid supported-profile documents; historical grid and live-journey dates are preserved.

- A 23 October ecosystem refresh: 17 checked source heads, 28 dated public discovery/metadata results, Archon's new entry and current 0.2 declarations. Older Session results and grid scores retain their original dates.

- Public About and ecosystem pages at `/about` and `/about/ecosystem`. About links to the GitHub project, the Validator and the ecosystem map; the map uses the repository's Markdown, keeps historical results in a disclosure and has an About breadcrumb. The map is linked only from About; `/ecosystem` has no page or redirect.
- A signed-out MCP tool-listing scenario and four live 0.2 targets. [Live evidence](docs/history/live-0.2-testing.md) separates completed checks from those requiring sign-in.
- The official Company validator now runs against Datalayer's two 0.2 SDK Companies as well as our mock, and in file mode in the validator cross-check, over 99 documents that declare 0.2. A flawed-Company lane (`npm run interop:flaws`) gives our mock one of ten known flaws at a time and records which checkers notice: the official validator, and our adversarial and strict agents. [`spec/official-checks-0.2.json`](https://github.com/adewale/pda/blob/fea1c9f010530aac2c5dc6a50b9c4b0cb07b23d9/spec/official-checks-0.2.json) maps each of the validator's 74 checks to ours. [The lanes](https://github.com/adewale/pda/blob/fea1c9f010530aac2c5dc6a50b9c4b0cb07b23d9/interop/vectors/official/README.md).
- The interop runner checks that every token response carries `Cache-Control: no-store` (`company.token-no-store`, RFC 6749 5.1), a failure in any cell where it doesn't.
- The live lane's conversation scenario is now `CL`: its greeting says it is a test needing no action, and it closes the conversation it opens. `C`, which leaves the conversation open, runs only in the local grid, and a new local scenario, `CC`, has the Company close a conversation the agent left open: the agent must see the close, get `conversation_closed` for a later message, and start a new conversation.

- Explicit 0.1 and 0.2 profiles over the existing validator and client, with version and revision in validation reports and interop cells.
- A hash-verified, licensed copy of the 0.2 specification, guides, Operations text, official changelog, schemas and Company validator. `npm run check:spec` verifies it offline; `npm run spec:drift` compares upstream without changing the pin.
- Separate 0.2 mock and Datalayer 0.25.0 peer entries reuse the existing adapters. Historical 0.1 peers and their pins remain available. The official Company validator runs in a separate one-sided lane.
- Focused regression coverage for exact-version refusal, discovery redirects, issuer audiences, MCP DPoP/Bearer selection, approvals and cross-company prompt injection.
- A 48-entry ledger accounts for every change in the pinned official changelog. CI verifies the snapshot and ledger; the importer refuses to overwrite snapshots.
- An updated [ecosystem map](docs/ecosystem.md) and a [repeatable upgrade procedure](docs/upgrading.md).
- Fake Personal Agents for the interop grid: `lenient-personal-agent` (the reference agent), `strict-personal-agent` (refuses any departure it finds, a SHOULD included, and reports it) and `sloppy-personal-agent` (the mistakes real agents make), our agent with a profile in the adapter's network seam ([interop-spec §2.1](docs/interop-spec.md#21-the-fake-implementations)). The lenient and strict ones run in the live lane; a live Company's `liveScenarios` limits what it is sent.
- [Testing your Poppy implementation with ours](docs/testing-with-us.md), the page to send another project's maintainer.
- Proof that an interop run tests what it says: before a live run the runner fetches the live identity as a Company would and stops if it doesn't answer or doesn't hold the runner's key, and before any cell each implementation's manifest must match its registry entry (profile, version, adversarial, and the identity it signs as) ([interop-spec §8.1](docs/interop-spec.md#81-what-the-run-is)).

### Changed

- The separate Datalayer 0.2 peers advance to SDK 0.26.0 at `0ff43c5`. A rebuilt smoke passes 18 cells; the full 3×3 run records 211 pass, 7 unexempted compatibility failures and 52 unsupported, with PDA passing all 74 exercised cells. The 0.1 peers and official-validator pin are unchanged.

- The dependency security refresh moves Zod to 4.6.6, Happy DOM to 21.0.4, Vitest to 4.1.12 and the Workers test plugin to 1.4.9. Wrangler 4.154.0 and Miniflare 5.20261023.1-beta are shared with the Vite plugin through scoped overrides because its published dependencies still pin affected versions. The lockfile is regenerated with the project's `--legacy-peer-deps` install policy.

- The interop harness's own implementations are renamed so the sets pair up: `pda-mock` is `lenient-company`, `pda-mock-strict` is `strict-company`, `pda-mock-v02` is `lenient-company-v02` and `evil-agent` is `evil-personal-agent`. Commands, known failures and CI use the new names; dated results keep the old.
- Print with Poppy's grid pin moves to `3360d8b`, draft 0.2, with its `ALLOW_INTEROP_TEST_HOSTS` setting; its ordering scenario OU now passes.
- Under 0.2, discovery checks the final serving host, preserving `www.`; domains sharing an issuer must agree on `auth`. Issuers remain exact strings and continue to key User IDs and Account Tokens.
- Under 0.2, client and Session assertions name the issuer. The endpoint-audience fallback remains limited to 0.1. Assertions still live for one minute, within both versions' bounds.
- MCP authentication follows the server's protected-resource metadata. DPoP-capable 0.2 servers receive proof-bound tokens; other MCP servers receive Bearer tokens bound to their exact resource URL.
- Read and error validation, mock behavior, trace checks and known-failure matching use the selected protocol version. A 0.1 ambiguity cannot exempt a 0.2 failure.

### Fixed

- The upstream drift check reports a removed current schema as drift and continues comparing the remaining files, while preserving other HTTP failures as unavailable checks.

- Overlapping decisions on a local approval claim the pending request atomically after discovery, so an approved write is dispatched once and a competing decline cannot overwrite it.
- Transcript outcomes use the Company's exact issuer and operation ID. API proposal results retain the issuer after cards expire; older results use a card's verified domain only when it identifies one issuer, otherwise they keep waiting for a known outcome.
- The overlapping-model-call budget test seeds legacy spending with its synthetic clock, so the seven-day retention rule does not delete its fixture as calendar time advances.

- The validator reports an API type other than `openapi` or `mcp` as an error in a 0.2 document too (section 6's MUST); our client still skips the API and uses the Company. The 0.2 profile had kept the information level meant for a document newer than the validator knew. `api-type-newer` is retired.
- The validator reports a blank or whitespace-only `organization.name` as missing, as it does a missing one.
- The adversarial agent (`evil-personal-agent`) signed its assertions for the token endpoint, so against a 0.2 Company, which wants the issuer, every attack failed before it was sent. It now uses the issuer from 0.2 on.
- Live interop cells use the configured wire version and stop if discovery declares another version. Legacy live entries retain their 0.1 default.

- Removed accidental acceptance of newer draft versions under 0.1 validation rules.
- Discovery caches keep exact requested host keys. Old unversioned caches are revalidated.
- MCP session caches belong to each client and its DPoP keys, await shared initialization, clear failures and refresh metadata within its bounded cache lifetime. Account or sign-in changes invalidate the active session and tool catalogue.
- Harness retries retain their protocol context, and simultaneous runs use separate result directories.
- Versioned snapshot page names no longer collide between `0.1/spec` and `0.2/spec`.
- Legacy budget retention uses its caller's clock. Production metering retains main's durable reservations, admission-day charges and idempotent settlement outbox.
- Snapshot parsing handles versioned pages and imported walkthrough constants. The requirement table is generated from the reviewed ledger.

### Upgrading

1. Review [the requirement delta and evidence](docs/history/poppy-0.2-upgrade.md), including limitations. Do not infer complete conformance from a version number.
2. Install the existing lockfile with `npm ci --legacy-peer-deps`. Run `npm run check:spec`, `npm test`, `npm run typecheck`, and both interop lanes before deployment.
3. Storage changes are additive. Keep the existing signing and encryption keys. Do not reset User IDs, Account Tokens or consent. Discovery caches can be refreshed; pending work retains its profile context.
4. Check discovery and a read against a test Company, then sign in with a test account and approve a sandbox operation. Record the actual deployed commit and outcome before promoting this entry to a dated release.

### Validation and rollout

The combined own-code lane passes 102 cells; PDA passes all 74 exercised cross-project cells. The official validator passes 69 available checks with five skips. The full test suite passes with 1,747 tests and one intentional skip after integrating main PR #12 and the upgrade audit. Seven peer compatibility failures remain visible in [the upgrade evidence](docs/history/poppy-0.2-upgrade.md#validation). This change has not been deployed. Optional feedback submission and anonymous browsing remain separate features.

### Rollback

Return to the previous deployment with its original configuration and keys. An older 0.1-only binary cannot safely operate at a 0.2 Company: stop those tasks first. Preserve pending revocations and reconcile uncertain operation outcomes before retrying. Additive task-context records can remain in storage. See [compatibility and rollback](docs/upgrading.md#state-and-rollback).

## Baseline — 18 October 2026

Repository baseline [`d8515e7`](https://github.com/adewale/pda/commit/d8515e7be4282014c6ebcf21d156ac689f333050), before this upgrade. This is a historical marker, not an invented release number. PDA implements draft 0.1 with Operations v1, a discovery validator, strict mock, interop grid, adversarial and property tests. Earlier changes are in [Git history](https://github.com/adewale/pda/commits/main/).

## Maintaining this file

For each release, move reviewed entries from Unreleased into a dated version entry. Include Breaking Changes, Added, Changed and Fixed where relevant, followed by Upgrading, Validation and Rollback. Name the Poppy version, exact upstream revision and Operations revision; link the official changelog and local snapshot. Explain operator actions and retain unresolved gates. Never mark a deployment or check complete without its evidence.

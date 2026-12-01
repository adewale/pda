# The Poppy ecosystem

A map of known projects around [Poppy, the Personal Agent Protocol](https://personalagentprotocol.org/), updated **1 December 2026** by a manual refresh. This review checks current source, published releases and public discovery; executed interop results name their exact revisions and dates. The earlier surveys remain frozen.

This page owns ecosystem observations. [Current protocol verification](poppy-0.4-conformance.md#current-verification) owns PDA's verification status; [the 1.0 upgrade](poppy-1.0-upgrade.md) records the published-version alignment. The [harness contract](interop-spec.md) describes the tests. The [frozen implementation catalogue](https://github.com/adewale/pda/blob/289c6592c6f6e629b1d525247f3c4e2243662bc2/docs/implementations.md) preserves the earlier licence and maturity survey.

<a id="the-spec"></a>
<a id="current-ecosystem"></a>
<a id="current-ecosystem--21-october-2026"></a>
<a id="current-ecosystem--28-october-2026"></a>
<a id="current-ecosystem--29-october-2026"></a>

## Current ecosystem — 1 December 2026

Poppy **1.0 remains the published version**, frozen on 14 November ([final 1.0 pin](../spec/version-1.0-retrieved-2026-11-19/README.md)); the [frozen 0.4 pin](../spec/draft-0.4-retrieved-2026-11-11/README.md) remains available. Upstream's latest commit changed the videos page, with no change to the pinned specification or Company kit. Draft 1.1 is separate. PDA's public build-info now reports clean `d0a52cd`, versions 0.4 and 1.0, and the final **19 November snapshot** for 1.0 ([receipt](evidence/ecosystem-2026-12-01/deployment.json)). This supersedes the old draft-build observation; [deployment tasks](deployment-tasks.md#1-configuration-and-accounts) owns release history and outstanding live checks. This survey made no deployment.

### The independent Company: Print with Poppy

[Current source `bae3a30`](https://github.com/spenciefy/print-with-poppy/tree/bae3a30b8c2eac25d8b9079bf44fcd98b71f4c52), dated 23 November, still implements **0.4**, Operations 3 and Mediated Sign-In 1. Both `printwithpoppy.com` and `sandbox.printwithpoppy.com` passed current discovery validation at 0.4, with no errors or warnings. Discovery does not establish their deployed source revision.

Unlike the homepage-only change reviewed in November, this revision changes the backend: agent guidance and the approval receipt recommend five small prints when the order has fewer, without adding prints automatically. The diff changes no authentication or protocol handler. **Current source passed all 30 isolated cases**: ten each with PDA, the lenient agent and the strict agent, with zero failures, warnings, unsupported cases or errors ([receipt](evidence/ecosystem-2026-12-01/interop.json)).

After the fresh run, the maintained grid peer advances from `20a3d56` to verified `bae3a30`, so CI exercises the current approval receipt. The registry and image default name the same revision; the run used a temporary override before this update. [The interop report](interop-spec.md#print-with-poppy-at-20a3d56) preserves the dated runs. Payments, printing and email in those isolated runs are simulated. No live authenticated journey or real order was attempted for this survey.

### Who implements Poppy — 1 December 2026

The [repository receipt](evidence/ecosystem-2026-12-01/repositories.json) records 65 repository lookups: 64 current heads, including the renamed `curtismu7/poppy-demo-LAB`, and one public repository now returning 404. Twenty-six heads are unchanged since 19 November. Selected source and README reviews are identified below; a changed head alone does not establish a protocol upgrade. New test identities and documentation proposals are recorded separately from executable implementations. **Except for the Print with Poppy run, no implementation below was executed against PDA in this refresh.**

| Project | Current observation | Evidence and limit |
| --- | --- | --- |
| [Datalayer Python and TypeScript SDKs](https://github.com/datalayer/personal-agent-protocol/tree/9dd4eeeb2f99b550c74eeb3d6d8fec267cfc08e9) | Stable **1.0.4** on npm and PyPI; final **1.0 remains the default**, with 0.4 selectable. A separate **1.1 alpha** is opt-in | Both profile modules and the changelog distinguish stable 1.0 from draft 1.1. Releases 1.0.2–1.0.4 fix Python/browser URL-parsing disagreements; the alpha does not turn on draft behavior by default. Still a candidate for authenticated independent 1.0 interop, not yet in PDA's grid |
| [PoppyLab / Iris](https://github.com/mpuig/poppylab/tree/f05c2af09c363951ff0f7947bd32877169da18de) | Now targets **1.0 + Operations 3**, with a Personal Agent and five fictional Companies | README describes Direct/Device Sign-In, PAR, DPoP, conversations and approvals. Shared core schemas inspected; this is not a full source audit or an executed PDA pairing. Its banking/energy extensions are lab proposals, not protocol standards |
| [Rhys Lindmark's Poppy / Commonplace](https://github.com/Rhys-Lindmark/poppy/tree/b9c294a91a62c3ac9adcafdc929f9124c7ddfe65) | Public **1.0 + Operations 3** agent/store sandbox, Commonplace integration and PoppyVal reports | Local delivery example includes scoped Direct Sign-In and approval. The Hermes tool's documented live scope is signed-out OpenAPI reads; authenticated sandbox results do not establish that broader hosted scope |
| [Auth0 Drift Bean sample](https://github.com/auth0-samples/auth0-poppy-sample/tree/843ab9fe905d9d161669b78899d3114e33b1d346) | **1.0** Company example with guest carts, account approval, browser join and scoped ordering | Reviewed the discovery example and SDK integration: API verification is explicitly enabled, with an agent allowlist. Uses beta Auth0 SDKs; the full journey needs a configured tenant and public HTTPS. Its API-only scripted agent cannot complete customer sign-in |
| [Descope `poppy-agent`](https://github.com/descope/poppy-agent/tree/b3df3529dca4023ced4a526bf7edabda041bde7b) | Source supports **1.0, 0.4 and 0.3** | Confirmed in `src/discovery.ts`; the public npm lookup for the renamed package still returned 404. Source availability does not establish PDA interoperability |
| [Authlete Company](https://github.com/authlete/poppy-company/tree/485e3f7d8f1166dc1b419f847a5925eb073b7eae) | Company configuration declares **1.0** | Public discovery is included in the live survey. The previously listed `authlete/poppy-agent-playground` now returns public 404, so its older patched-client observations remain historical |
| [Magento module](https://github.com/brosenberger/module-poppy/tree/ed3a8dff126d9799903c044c00351dd055eb0043) | **1.0 signed-out Company** support, beyond its earlier discovery-only scope | README documents Session verification, tasks and feedback. No OAuth sign-in, access tokens, conversations or browser handoff. Module release 1.1.0 is a package version, not a claim to implement Poppy 1.1 |
| [AgentConnect DSH client](https://github.com/AgentConnect/dsh-pap) and [Service Agent](https://github.com/AgentConnect/service-agent) | The client describes **1.0**; the separate service still describes **0.3** | Different projects and roles. The service's current README and public discovery were checked; its version cannot be inferred from the client's |
| [Scelto for WooCommerce](https://github.com/personal-agent-protocol/personal-agent-protocol/issues/117) | Reports 1.0 discovery with 0.4/0.3 alternatives, MCP, conversations and **Operations 2** for Muse compatibility | Author reports successful Muse journeys on a test shop. The older Operations version is a concrete compatibility limit; this was not independently reproduced |
| [Vishkaty's agent checker](https://github.com/vishkaty/poppy-agent-conformance/tree/1b06bb9aa52aef18b1403d01a8b5721eeaba2dbd) | Now documents **41 checks** against published 1.0 | A signed-out test Company judges recorded agent requests; two checks require two Companies. Verification against the agent's published keys is opt-in. Most checks concern Sessions and delegations; sign-in, browsing, tasks and Operations remain outside its coverage |
| [Poppy Readiness](https://github.com/karanrao/poppy-readiness) | New **1.0** Company checker with 41 catalogued checks | Source catalog and README reviewed. Exercises signed-out Sessions and selected APIs; no sign-in, conversations, browser join or extensions. Its active probes are not part of this metadata-only survey |
| [Kirkaldy's Poppy study](https://github.com/kkrlstrm/kirkaldy-conformance-kit/tree/main/studies/poppy-1.0) | Separate effect-observer tests of retries, sign-out and approval behavior | Published study names Datalayer Python **0.35.0**, not current 1.0.4. Results belong to that build and configuration, not all implementations or the complete final spec |
| [Tallygator](https://github.com/personal-agent-protocol/personal-agent-protocol/issues/122) | Store scanner with Poppy file checks, reported on 22 November | File-only review, no Session or sign-in. Validator source was not public in the report. Its store counts are a separate sample and are not added to ours |

The receipt also retains earlier SDKs, demos and checkers. Changed repositories whose current wire support was not reviewed have no new support claim. `Himalayas-App/poppy-test-agent` and `vishkaty/poppy-test-agent` publish test identity material; Decagon's repository is an extension-proposal snapshot; the tutorial candidate's README is a project-template heading. None is counted here as a newly verified agent or Company implementation.

### Public discovery

**98 exact hosts** were checked: the same 80 as 19 November and 18 additional hosts from recent reports and examples. Reads used the current validator, sequentially, with at least one second between hosts. The temporary proxy-compatible transport pinned TLS to DNS-checked public addresses and identified the validator; it made metadata GETs only ([method and reports](evidence/ecosystem-2026-12-01/discovery.json)).

| Result | Hosts | Meaning |
| --- | ---: | --- |
| Valid selected 1.0 discovery | **34** | Includes new/current samples at Commonplace, PoppyLab’s bank, RuntimeWire, Himalayas, BlockFit and the newer test Companies |
| Valid selected 0.4 discovery | **12** | Includes both Print with Poppy hosts, the Shopify samples and `app.mercury.com` |
| Unsupported version | **35** | No supported document was selected; their own-version conformance was not judged |
| Supported-version discovery rejected | **5** | The chain broke a validation rule; its declared version was insufficient |
| Indeterminate | **12** | A refused, missing or failed fetch prevented a check |

In the same 80-host sample, valid discovery rose from **25 to 34**: 23 at 1.0 and 11 at 0.4. The 18 additions contributed another 12 valid chains. The receipt keeps these samples separate. Ticket Fairy still serves 0.2 at its root but links a same-host **1.0** document in `supported_versions`, which the validator selected and accepted; counting only the root version would misclassify it. Counts are hostnames, not unique Companies, and warning-only reports can still be valid. Older unsupported versions were not judged against their own rules. A failed fetch is inconclusive. Exact hostnames matter: an apex and its subdomain may serve different documents or disagree about `organization.domain`. None of these checks starts a Session, signs in or verifies an action.

### Platform rollout and public claims

[PAP Checker's directory](https://papchecker.com/sites) reports **16,534 publishing sites** on 1 December: 8,179 declaring 1.0, 8,293 declaring 0.4 and 62 older versions. It attributes 8,287 to Shopify, 7,739 to Wix, 394 to Salla and 20 to Tiendanube, alongside 79 company-authored sites representing 74 organizations ([source record](evidence/ecosystem-2026-12-01/directory.json)). These are the directory's observations of published files; they do not measure successful Sessions or transactions. Its totals can grow as it finds sites, without a matching number of new implementations.

Shopify's template still declares 0.4 and advertises UCP; Wix and Salla templates declare 1.0. **PDA does not implement UCP**, so accepting a merchant's discovery document does not itself enable its shopping flow. [Shopify's developer response](https://community.shopify.dev/t/how-will-personal-agent-protocol-sessions-surface-to-apps/38467/3) describes the automatic discovery-to-UCP path. Vendor rollout claims and partner lists remain separate from our measurements.

**What this changes for PDA.** Keep 0.4 for Print with Poppy and the sampled Shopify templates. For independent final-1.0 testing, Datalayer remains a strong authenticated Company candidate; PoppyLab, Rhys's runnable pair and Auth0's sample provide additional candidates with different setup needs. Vishkaty's checker can add an agent-side view of Session behavior. Each needs a reviewed adapter or a controlled journey and an actual run before entering the verified grid. UCP support would be separate implementation work. This update adds evidence and candidates, not a compatibility claim for untested pairings.


## Historical observations

The [19 November survey](https://github.com/adewale/pda/blob/d0a52cd2d0154bde07783d116ee51401fd9c8a7a/docs/ecosystem.md#current-ecosystem--19-november-2026) is frozen with its [repository, discovery and interop receipts](evidence/ecosystem-2026-11-19/repositories.json).

The [12 November survey](https://github.com/adewale/pda/blob/848df6b2ce82d497794964f251885644aa45f4ef/docs/ecosystem.md#current-ecosystem--12-november-2026) is frozen at the last revision that held it, with its [discovery](evidence/ecosystem-2026-11-12/discovery.json) and [repository](evidence/ecosystem-2026-11-12/repositories.json) receipts.

The [29 October observations](https://github.com/adewale/pda/blob/c79324a007d5a658a339f2c1fb922aac60b73e47/docs/ecosystem.md#current-ecosystem--29-october-2026), at 0.3, are frozen at the last revision that held them ([receipt](evidence/ecosystem-2026-10-29/discovery.json)). The earlier surveys, scorecard and fault-line analysis are [frozen at their recorded revision](https://github.com/adewale/pda/blob/289c6592c6f6e629b1d525247f3c4e2243662bc2/docs/ecosystem.md#earlier-observations--28-october-2026). They are evidence of those dates, not an additional current inventory.

## Earlier observations — 28 October 2026

See the [frozen survey](https://github.com/adewale/pda/blob/289c6592c6f6e629b1d525247f3c4e2243662bc2/docs/ecosystem.md).

## Dated implementation catalogue — 12–18 October

See the [frozen survey](https://github.com/adewale/pda/blob/289c6592c6f6e629b1d525247f3c4e2243662bc2/docs/ecosystem.md).

## Personal Agents

See the [frozen survey](https://github.com/adewale/pda/blob/289c6592c6f6e629b1d525247f3c4e2243662bc2/docs/ecosystem.md).

## Companies and Company SDKs

See the [frozen survey](https://github.com/adewale/pda/blob/289c6592c6f6e629b1d525247f3c4e2243662bc2/docs/ecosystem.md).

## Both-sides SDKs

See the [frozen survey](https://github.com/adewale/pda/blob/289c6592c6f6e629b1d525247f3c4e2243662bc2/docs/ecosystem.md).

## Checkers, validators and linters

See the [frozen survey](https://github.com/adewale/pda/blob/289c6592c6f6e629b1d525247f3c4e2243662bc2/docs/ecosystem.md).

## Companies you can reach

See the [frozen survey](https://github.com/adewale/pda/blob/289c6592c6f6e629b1d525247f3c4e2243662bc2/docs/ecosystem.md).

## Adjacent and declined

See the [frozen survey](https://github.com/adewale/pda/blob/289c6592c6f6e629b1d525247f3c4e2243662bc2/docs/ecosystem.md).

## How they work together

See the [frozen survey](https://github.com/adewale/pda/blob/289c6592c6f6e629b1d525247f3c4e2243662bc2/docs/ecosystem.md).

### Scorecard

The [dated scorecard](https://github.com/adewale/pda/blob/289c6592c6f6e629b1d525247f3c4e2243662bc2/docs/ecosystem.md#scorecard) retains the original results and attribution. It is not a current compatibility ranking.

```mermaid
flowchart LR
  agent[Personal Agent] --> proxy[Recording proxy]
  proxy --> company[Company]
  proxy --> evidence[Versioned evidence]
```

## Open fault lines

See the [frozen survey](https://github.com/adewale/pda/blob/289c6592c6f6e629b1d525247f3c4e2243662bc2/docs/ecosystem.md).

## How to update this map

Refresh only when a concrete integration or protocol decision needs it. Update the current observation above with its date, pin and evidence; do not propagate counts into proposals or historical surveys. Runtime peer pins belong in `interop/registry.json`; current verification belongs in [the verification report](poppy-0.4-conformance.md#current-verification).

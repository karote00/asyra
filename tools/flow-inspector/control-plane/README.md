# Flow Inspector Core Proof

The existing Flow Inspector canvas verifies two real Factory flows: deferred publication and
cancellation after immediate publication. Six formal obligations map to three
concrete architecture steps shared by both flows. The living Phase 3/4 contract
is defined in [CORE_PROOF.md](../../../docs/ai/tools/flow-inspector/CORE_PROOF.md).

## Run Locally

Use the repository's declared Node.js 24 and Yarn 4.3.1 environment on macOS or
Linux. From the repository or this PR's worktree root, install the existing locked
dependencies if needed:

```bash
yarn install --immutable
FLOW_PROOF_URL=http://127.0.0.1:4318 node tools/flow-inspector/control-plane/cli.cjs serve
```

Open <a href="http://127.0.0.1:4318" target="_blank" rel="noopener noreferrer">the local catalog</a>.
Open <a href="http://127.0.0.1:4318/transaction-atomicity" target="_blank" rel="noopener noreferrer">Transaction Atomicity</a> to see its catalog,
seven architecture cards, connections, zoom, filters, and detail panel intact.

Short routes such as `/transaction-atomicity` and `/ai-drawing-performance` support
direct opening and reload. Old workspace hash links convert to their corresponding
short route; static files opened directly retain hash navigation. The Control Plane remains loopback-only. A future deployment can retain these
root-mounted routes by supplying the documented workspace base/path-routing
marker and route handling; uploading the static files alone does not enable
path routing. Public hosting and access control are outside this local proof.

1. Expand **Flow verification** in the existing detail panel. Select
   **Current source** and click **Run all flows**. Expect both flows and
   all six checks to pass.
2. Select **Inverse regression demo** and run again. Expect the commit flow to
   pass while cancellation fails `cancel.outcome` and `cancel.delivery`.
   Choose **Cancel an already visible change** under **Evidence on canvas** to
   see the two failed owner cards on the same graph.
3. Inspect a failed card and its contract, then select **Current source** and
   run again. All checks should recover. Earlier attempts remain selectable.
4. Right-click a mapped card (or use `Shift+F10`) and choose a linked flow to run
   its three obligations. The detail panel also provides **Verify linked flow**.
   Select the other flow to confirm it remains unverified for that attempt.
5. Expand **Captured source and recent attempts** to inspect source identity and
   select retained results. Mapping/architecture/configuration versions and the
   runner environment identify each attempt. Report and source-manifest links
   open the exact retained artifacts in another tab. Targets without a verification
   contract stay read-only.
6. Expand **Mapping review** and choose **Prepare mapping diff**. An unchanged
   checkout reports no changes. For a real test rename, update its `testName` in
   `packages/factory/flow-contracts.json` and the corresponding formal test title,
   then prepare again. Inspect the old/new binding, enter a reason, and accept or
   reject it. Verification refuses an unaccepted mapping. Acceptance starts a new
   mapping revision and requires fresh evidence; rejection keeps the previous
   accepted revision. Revert the proposed source edits before running that old
   revision again. Reviews and reasons remain available after reload.

All registered negative demonstrations run against the same six assertions:

| Scenario                | Deliberate violation        | Expected failed obligations         |
| ----------------------- | --------------------------- | ----------------------------------- |
| `inverse-regression`    | Corrupt inverse handoff     | `cancel.outcome`, `cancel.delivery` |
| `omitted-replay`        | Omit rollback replay        | `cancel.outcome`                    |
| `premature-publication` | Publish deferred data early | `deferred.delivery`                 |
| `forbidden-commit`      | Commit after cancellation   | `cancel.outcome`, `cancel.delivery` |
| `omitted-compensation`  | Omit shared compensation    | `cancel.delivery`                   |

Each negative demonstration transforms the isolated copy of the real Factory
implementation; it never edits your working source or weakens the assertions.
Each attempt has its own scenario, source digest, Git HEAD, audit, and raw report.
The digest includes uncommitted source and identifies a captured snapshot, not a
continuously watched checkout or deployed environment.

Use **Cancel run** to stop active verification and `Ctrl+C` to stop the server.
To use the CLI while the board is open, prefix a command with
`--url http://127.0.0.1:4318`. Both clients then use that server's action service
and store. Without `--url`, the CLI requires exclusive local store ownership.
Choose a free port for this tool; do not terminate another application's server.

## Durable Results and Corrected Invocations

Test producers write immutable observations under `tmp/flow-inspector/test-results`.
The Inspector can stay closed throughout testing. Startup loads these files and
an open Board polls for changes every 1500 ms; neither action starts tests.
Source edits alone do not clear failures. Run the relevant test through its
existing adapter/reporter to publish new evidence. Vitest watch publishes only
the modules in that cycle's runner specifications, not unrelated cached files.

To declare exact intent before a supported invocation, save a request inside the
repository and pass its repository-relative path through `FLOW_RESULT_REQUEST`:

```json
{
  "version": 1,
  "manifestPath": "apps/asyra-design/playwright-functional-flow-contracts.json",
  "caseIds": ["functional.group-interaction.61aff3d7b873"]
}
```

For a corrected invocation, add `predecessorId` and a nonempty `reason` to the
request. Existing selected-case Inspector reruns attach this metadata automatically.
Successful discovery with failed assertions retires a supported no-tests warning,
while the actual product failure stays current. Empty, skipped, stale, unfinished,
unrelated or partially covered results do not prove recovery. Detection requires
the structured Playwright zero-case report and its supported runner error, not
message text alone. Unknown warning classes retain existing exact-scope behavior;
explicit correction does not suppress them.

Older completed zero-case records without intent require an explicit association:

```bash
node tools/flow-inspector/control-plane/observation-files.cjs associate PREDECESSOR_UUID SUCCESSOR_UUID tmp/correction-request.json
```

The request declares the admitted case IDs and reason. The command checks original
record digests, mappings, execution identity, order and complete executed coverage.
It writes a separate immutable association; it does not rewrite either record.
Board historical warnings and compact investigation summaries include the
successor and replacement reason. An unresolved association remains explicit.

Export or import retained results without running a product test:

```bash
node tools/flow-inspector/control-plane/observation-files.cjs export tmp/results-bundle
node tools/flow-inspector/control-plane/observation-files.cjs inspect tmp/results-bundle
node tools/flow-inspector/control-plane/observation-files.cjs import tmp/downloaded-results-bundle
```

Use a fresh export destination. A bundle includes the original observation files,
retained attachment bytes and correction associations. Imports check integrity,
paths, coverage and existing conflicts before publishing; repeating an identical
import is harmless. Keep the downloaded directory inside the repository.

CI exports complete bundles from the existing Design and collaboration producers,
including failed runs. Final aggregation downloads them, verifies they contain the
same raw report as the producer envelope, and projects every retained case using
the shared reader. Missing selected evidence blocks the aggregate; unselected
producers remain explicitly not selected. Existing required jobs, fixed-case gate
checks and tool self-tests retain their authority. Aggregation never reruns product
tests. Bundles retain the original repository/base/head/integration/run/attempt.
For CI inspection, set the six corresponding `FLOW_RESULT_*` variables to that
execution when calling `inspect`; imported CI runs remain historical in the local
Board and cannot clear local failures. CI artifacts expire after seven days;
ignored local result storage is not a permanent archive or an automatic sync.

## Locate Failures from an Existing Test Run

Add the optional reporter alongside the normal reporter to the same Vitest
invocation. It observes the original assertions and exit status; it does not
launch a diagnostic rerun. From the repository root:

```bash
# Existing Design shortcut assertions, with their jsdom environment.
yarn workspace @asyra/asyra-design exec vitest run --environment jsdom --maxWorkers=1 --no-file-parallelism src/features/undo-redo/__tests__/feature.test.ts --reporter=default --reporter=../../tools/flow-inspector/control-plane/vitest-reporter.mjs

# Existing Factory transaction assertions and their source-owned config.
node node_modules/vitest/vitest.mjs run --config packages/factory/src/__tests__/flow-proof.config.ts --reporter=default --reporter=./tools/flow-inspector/control-plane/vitest-reporter.mjs

# Existing Factory History replay assertions (all 14 cases mapped).
node node_modules/vitest/vitest.mjs run --config packages/factory/src/__tests__/history-replay.config.ts --reporter=default --reporter=./tools/flow-inspector/control-plane/vitest-reporter.mjs

# Existing Design execution assertions (23 cases across seven nodes; no live model).
node node_modules/vitest/vitest.mjs run --config apps/asyra-design/server/__tests__/execution-flow.config.ts --reporter=default --reporter=./tools/flow-inspector/control-plane/vitest-reporter.mjs

# Existing Render viewport assertions (six cases at the render adapter owner).
node node_modules/vitest/vitest.mjs run --config packages/render/src/__tests__/navigation-flow.config.ts --reporter=default --reporter=./tools/flow-inspector/control-plane/vitest-reporter.mjs

# Existing reusable-tool composition assertions (four responsibility nodes).
node node_modules/vitest/vitest.mjs run --config packages/ai-agent-runtime/src/__tests__/recipe-flow.config.ts --reporter=default --reporter=./tools/flow-inspector/control-plane/vitest-reporter.mjs

# Existing Pixi engine adapter assertions (27 cases; mocked Pixi, no GPU proof).
node node_modules/vitest/vitest.mjs run --config packages/render-engine-pixi/src/__tests__/navigation-flow.config.ts --reporter=default --reporter=./tools/flow-inspector/control-plane/vitest-reporter.mjs

# Existing Preset vector material assertions (11 engine-neutral source cases).
node node_modules/vitest/vitest.mjs run --config packages/preset/src/__tests__/navigation-flow.config.ts --reporter=default --reporter=./tools/flow-inspector/control-plane/vitest-reporter.mjs

# Existing Preset compound coverage assertions (16 source cases at the same node).
node node_modules/vitest/vitest.mjs run --config packages/preset/src/__tests__/coverage-flow.config.ts --reporter=default --reporter=./tools/flow-inspector/control-plane/vitest-reporter.mjs

# Human and agent clients read the same retained context; no proof lock is needed.
node tools/flow-inspector/control-plane/cli.cjs test-results
node tools/flow-inspector/control-plane/cli.cjs test-results <run-id>
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 test-results <run-id>
```

Open `/render-delta-update`, `/reusable-tool-composition`, `/render-engine-boundary`, `/ai-execution-flow`, `/history-replay`, `/history-shortcut` or `/transaction-atomicity` on the
local Board. The
**Test failure locations** section lists all observed failures, including
unmapped failures. Selecting a mapped failure focuses its declared owner card
and shows the original assertion, implementation boundary, source identity and
original invocation. Cross-target links open the appropriate existing canvas.
Each error retains runner-supplied expected/actual/diff text separately, including
multiple soft assertions and empty values. Missing historical details are shown
as unavailable, never reconstructed. The history selector also exposes setup
errors with original stacks, run-associated differences and full reports without
cases; execution errors never mark a product node. Historical cross-target links select the retained run.
After a rerun, **Latest observed result per test** updates only the tests actually
executed; skipped siblings from a filtered rerun cannot clear their prior
failures. Equal-start concurrent results remain visible. Previous failure records
remain selectable. It does not mean the
working tree is continuously verified. Old architecture versions never color
new canvas nodes.

The mapping scope includes the two Design shortcut cases, registered Factory
transaction cases and all 14 Factory journal-backed History cases. History
observations cover recording, rollback, staged-delivery settlement and replay,
not complete App state or rendering. Exact mappings preserve the original two
replay identities; mapping completeness alone grants no accepted baseline.
The 23 existing Design execution cases map to request, compose, prepare, apply,
inspect, settle and observe, with exact implementation locations. Their isolated
config uses source entries and rejects undeclared workspace dependencies; no
live provider is invoked. Controlled capability, scheduling and stale-evidence
faults exercise separate nodes without changing assertions.
The six existing Render viewport cases map to `orchestrate-render-adapter` with
precise ViewportLayer and collaborator paths. Its source-only config includes
the public recording-engine test adapter, uses one worker, and rejects undeclared
workspace imports. These observations cover viewport orchestration, not actual
Pixi output or all rendering behavior. A camera-retention fault reaches the
existing adapter node; source-load errors remain execution failures without a
guessed node.
The four existing reusable-tool composition cases are also a default observation
source. They map to admission, registration, invocation and persistence with exact
implementation paths and sections in `TOOL_SPECIFICATION.md`. The source config
supports ordinary runs with one worker and rejects undeclared workspace imports.
Independent admission, retry-receipt identity, call-inventory and reload-inventory
faults exercise the four original assertions; combined faults retain all four
nodes. Recovery preserves historical evidence, and source-load errors do not
invent a node. These cases use injected in-memory host adapters, not live models,
actual disk durability or complete host security integration.

The 27 existing Pixi engine adapter cases are a default observation source through
`packages/render-engine-pixi/navigation-flow-contracts.json`. Their declared
investigation entry is `pixi-render-engine.ts` at `execute-render-engine`, with
sections from the same authoritative Render-Engine Boundary specification. The
source-only config resolves the public engine and testing entries, uses one worker
and rejects undeclared workspace imports. The tests mock Pixi; they do not prove
GPU pixels or complete rendering behavior. Transform-group faults locate the
engine independently of Render adapter faults on the same Inspector. Exact test
identities keep their overlapping flow/case labels distinct, and rerunning one
source cannot clear the other's unrun failure. Load errors stay execution evidence.

The 11 existing Preset vector material cases are a default observation source
through `packages/preset/navigation-flow-contracts.json`. They map to
`evaluate-vector-material` on `render-delta-update`, with exact vector, fills and
compound-fill implementation paths. The step's authority remains
`docs/ai/framework/packages/preset.md`. The source-only config supports ordinary
and captured runs through the declared public Core/Render/Utils dependency closure,
uses one worker and rejects undeclared workspace imports. The existing coverage-hit
fault locates `navigation.native`; rerunning a passing same-node sibling cannot
clear that unrun failure. Full recovery preserves historical evidence. Public
source-load errors retain their original evidence without inventing a node.
These cases prove neutral material/coverage projections and canonical-data
preservation, not GPU output or complete vector geometry behavior.

The 16 existing Preset compound coverage cases are a default observation source
through `packages/preset/coverage-flow-contracts.json` on the same
`evaluate-vector-material` node. Eight direct coverage cases point to
`vector-compound-fill.ts`; eight strategy integration cases also point to
`vector.ts` and `fills.ts`. Ordinary and captured runs preserve their original
source assertions. The existing parity fault locates three distinct evenodd
failures. Filtered nonzero runs cannot retire them, and coverage recovery cannot
clear an unrun material failure at the shared node. Full recovery preserves both
histories; source-load errors remain execution evidence. These cases cover bounded
neutral coverage semantics and projections, not GPU output or all vector behavior.

Other tests remain explicitly unmapped. Exact implementation
paths are provided where declared; otherwise the responsible step boundary is
shown with unavailable precision. Mapping identifies an investigation starting
point, not the proven defect or a restriction on the eventual fix.

Records live under `tmp/flow-inspector/test-results/` with raw reports, run UUID,
Git HEAD, mapped-input fingerprints and original command. Runner errors and
incomplete runs do not become node failures or accepted proof. These are local
observations, not baseline acceptance. The reporter is opt-in developer tooling
and adds nothing to products built with Asyra. `FLOW_LOCALIZATION_ROOT` can select
an isolated checkout; `FLOW_LOCALIZATION_MANIFESTS` can supply a JSON array of
existing admitted manifest paths. These environment values must be retained
when reproducing a custom invocation. No credentials or arbitrary environment
variables are captured.

## CLI and CI Proof

Periodic formal verification does not require a model or AI credentials.
An external CI agent may orchestrate supported commands, but GitHub agent setup
alone does not make the current macOS subscription adapter portable to CI.
Unattended AI repair, machine authentication and protected remote verification
remain separate integrations owned by the operator.

If a provider task stops with **Provider follow-up required**, save its audit
and candidate diff using the Board links. Check the provider's account usage
and service status; contact provider support for unexplained activity using
timestamps and task/attempt IDs, without credentials. Local IDs are not remote
request receipts. **Hand off to human** preserves manual review, not model
resumption. A recorded app-server interruption confirmation does not prove cloud
execution or billing settlement. Missing confirmation stays unknown. This
adapter has no remote receipt query after disconnect; preserve the unresolved
record and do not delete it or create a new store to bypass the dispatch block.

```bash
# Pass only when all six supported obligations pass.
node tools/flow-inspector/control-plane/cli.cjs verify

# Run the three obligations belonging to one supported flow.
node tools/flow-inspector/control-plane/cli.cjs verify deferred-publication

# Deliberately fail cancellation. An exit code of 1 is expected here.
node tools/flow-inspector/control-plane/cli.cjs negative

# Run a particular registered demonstration (expected exit code: 1).
node tools/flow-inspector/control-plane/cli.cjs scenario premature-publication

# Require baseline, all five precise negative failures, and baseline recovery.
# This command exits 0 only when the entire negative proof succeeds.
node tools/flow-inspector/control-plane/cli.cjs prove

# Attach to a running board without opening a second store.
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 status
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 verify

# The same prefix also works for these commands; replace ids with returned UUIDs.
node tools/flow-inspector/control-plane/cli.cjs show <attempt-id>
node tools/flow-inspector/control-plane/cli.cjs cancel <attempt-id>
node tools/flow-inspector/control-plane/cli.cjs mapping-diff
node tools/flow-inspector/control-plane/cli.cjs mapping-accept <review-id> "Reviewed test rename"
node tools/flow-inspector/control-plane/cli.cjs mapping-reject <review-id> "Keep current mapping"
```

The command exits nonzero for missing or malformed evidence, unknown mappings,
skipped obligations, runner errors, cancellation, and timeout. `prove` does not
accept an arbitrary failure as proof. CLI and board share the same action service.
Completed attempt records and copied inputs remain under `tmp/flow-inspector/runs/`.
They are local artifacts and are not committed or published.

## Formal Tests

```bash
node --test --test-concurrency=1 tools/flow-inspector/control-plane/__tests__/{contracts,snapshot,runner,evidence,store,service,server,mapping,cli,evolution,ci-context,ci-evidence,operations,target-evidence}.test.cjs
FLOW_PROOF_URL=http://127.0.0.1:4318 node --test --test-concurrency=1 tools/flow-inspector/control-plane/__tests__/board*.test.cjs
```

The browser test uses the repository's existing Playwright harness. CI sets
`FLOW_PROOF_BROWSER_CHANNEL=chrome` to use the runner's installed Google Chrome;
set the same variable locally to use installed Chrome. No browser or dependency
is downloaded by the test. Use a free `FLOW_PROOF_URL` port for tests; they never
stop an existing listener. For example, use port 4319 while a board runs on 4318.
The test starts the actual server, runs real Factory checks, exercises the page,
and records desktop/mobile screenshots plus source identities under
`tmp/flow-inspector/visual-review/`.

CI runs the focused tests and `prove` directly in `validate`, without a wrapper
that masks failing assertions. The E2E job also runs the permanent browser test.
Required-check enforcement itself remains a repository setting.

## Boundaries

This is a trusted local development tool, with one bounded runner process group,
loopback access, per-start mutation capability, explicit cancellation, and durable
attempt identity. It does not sandbox hostile code. It supports these two flows;
arbitrary flow onboarding, autonomous execution/token controls, unconfigured external
mutations and shared team hosting remain outside this trial. The separately
activated bounded GitHub review is documented below. The Phase 4 CI
admission adapter is implemented; mandatory protected remote execution remains
blocked as described below.

The first local store trusts the checked-in mapping. Later test-name changes
require explicit review against the accepted revision. This policy cannot add,
remove, or weaken obligations, alter flow semantics, or accept a changed target
architecture. Such evolution uses the separate candidate/version review actions below. Format-1
historical attempts remain readable but do not gain format-2 provenance guarantees.

The static viewer and React workspace remain owned by
`tools/flow-inspector/workspace/`. Framework and App runtimes do not depend on this
tool, and this checkpoint does not change their package versions. The local
server composes its adapter into the existing target document; static and
standalone files do not load the adapter or require a server. No separate board
or replacement canvas is introduced.

## Phase 4 Operational Trial

Support is exactly the two Factory flows and six obligations above. Every command
also accepts the same `--url` prefix to share the running board's state. The server
selects `FLOW_CI_BASE` (default `origin/main`); HTTP callers cannot override it.
Run `git fetch origin main` before selecting a base. Local dirty snapshots remain
visible evidence and cannot become a protected integration result.

```bash
# A behavioral trial can pass while delivery stays blocked.
node tools/flow-inspector/control-plane/cli.cjs ci-trial
# Real inverse-regression demonstration: expected exit 1 and exact cancel failures.
node tools/flow-inspector/control-plane/cli.cjs ci-demo
# Recover all six obligations on the same captured source: expected exit 0.
node tools/flow-inspector/control-plane/cli.cjs ci-trial
# Strict delivery command: expected exit 1 until external protection is proven.
node tools/flow-inspector/control-plane/cli.cjs ci
node tools/flow-inspector/control-plane/cli.cjs shared
```

On **Transaction Atomicity**, expand **Flow verification**, then **Contract
versions and CI**. **Demonstrate CI rejection** uses the selected negative
scenario (inverse regression when Current source is selected). **Run CI aggregate**
recovers baseline evidence. Inspect the CI blockers and envelope link; **Retry
selected run** preserves mode/scenario and creates a new attempt. Request identity
replay through the API still returns the original attempt. The existing canvas,
connections, zoom, navigation and detail panel are retained.

**Shared baseline view** reports goals, remaining obligations and implementation
work, confirmed failures, potential impact, source baseline and observation time.
**Report work** is an explicit author report; even complete work cannot set tests
or delivery green. **Open shared snapshot** exposes the same immutable projection
at `GET /api/shared`. Save that JSON to share an observation; it is a trusted local
snapshot with a fingerprint, not a signed hosted team service. Polling does not
recapture source or recompute evidence.

### Version and retirement review

1. Change the contract/test source in the feature checkout, then run `candidate`.
   Candidate evidence is never current accepted conformance.
2. Run `contract-diff <attempt-id> [relations.json]`, or **Review candidate**
   in the panel. Rename/move retain stable obligation ids; content changes need
   review and fresh proof. Missing selectors and unknown evidence block acceptance.
3. Split/merge use explicit relations, for example
   `[{"kind":"split","before":["old.case"],"after":["new.a","new.b"]}]`.
   The board has the same relation type and predecessor/successor controls.
4. Review the exact base and candidate and run `contract-accept <review-id>
"reason" [retirement.json]` or `contract-reject <review-id> "reason"`.
   Retirement JSON is the exact array of removed ids, e.g. `["old.case"]`.
   The separate `retire-contract` capability is required for removal. Local trusted
   operators hold it; future untrusted callers must not be granted it implicitly.
5. Every accepted version and decision survives restart, with previous obligations
   readable in history. Removal is never inferred from absent tests. Accepted
   changes invalidate local and imported CI success, including unchanged contract
   digests with a new accepted revision. Re-run proof after acceptance.

### CI evidence admission

`ci-trial` in the existing `validate` workflow executes real all-flow cases at the
checked-out integration revision. `FLOW_CI_EMIT_EVIDENCE=1` emits a gzip/base64
`FLOW_CI_ENVELOPE=` log record containing the exact raw report and source manifest.
This transport adds no provider success authority. A green `validate` is not a
protected `flow-contract-aggregate` check.

The bounded adapter admits one independently registered delivery context per
server start. Supply `FLOW_CI_ADMISSION` as a repository-local JSON path containing
`{ "expected": ..., "accepted": ... }`. `accepted` is the admitted contract from
the trusted Git base (including its definitions); `expected` is independently
verified repository/base/head/integration, runId/attempt, source/configuration/
lockfile/policy digests and optional live protection observation. The permanent
`operations.test.cjs` demonstrates the exact schema and ingestion/replay behavior.
Do not build this trusted file by copying the candidate envelope's claims.

Run `ci-ingest <envelope.json>` or POST `{ "envelope": ... }` to `/api/ci/ingest`
with the server's capability. The configured run identity, raw assertions,
complete accepted inventory and artifact fingerprints must agree. Exact replay
returns the original record; conflicts and old attempts are refused. Result and
audit persist atomically. `GET /api/ci/<id>/artifacts/report` and `/envelope` verify
the retained artifact fingerprint. A changed accepted version invalidates the
imported result. Without independently configured admission, ingestion refuses;
without proven protection, admitted evidence still has delivery **blocked**.

This release implements neither GitHub webhook registration nor remote workflow
dispatch from a card. Card CI actions execute the same local aggregate trial.
Remote automatic transport and a protected issuer must be connected and verified
before the Phase 4 mandatory-CI acceptance criterion can close.

### GitHub Enforcement Gap

Observed on 2026-09-07 for `karote00/asyra` main: classic branch protection returned
404; effective ruleset `11441653` (`protect-main`) is active and contains deletion,
non-fast-forward and pull-request rules, with no required status checks. This
personal public repository therefore does not currently enforce the proposed
aggregate. Recheck the live state with:

```bash
gh api repos/karote00/asyra/rules/branches/main
gh api repos/karote00/asyra/rulesets/11441653
gh api repos/karote00/asyra/branches/main/protection
```

Necessary external work, requiring separately authorized repository/provider
administration:

- Select an independently protected verifier source: an available organization
  required workflow pinned to a reviewed source, or a dedicated trusted GitHub
  App check issuer. Confirm product/account availability before selection.
  A candidate-editable Actions workflow with the same check name is insufficient.
- Register `flow-contract-aggregate` as required, bind its expected issuer, require
  up-to-date integration, and protect verifier/assertion/policy changes with
  independent review. Bootstrap the accepted verifier revision explicitly; this
  PR changes gate files and cannot approve its own policy update.
- Connect trusted remote execution/ingestion without exposing issuer credentials
  to candidate code. Independently bind base, PR head, actual merge/integration
  revision, raw case artifacts, verifier version and live protection observations.
- Exercise a real PR that removes an obligation, weakens the workflow, spoofs a
  green provider result, uses stale integration evidence, and contains the actual
  runtime regression. Each must block merge. Restore the correct source and prove
  all supported flows pass at the exact integration revision.

Relevant authorities: <a href="https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks" target="_blank" rel="noopener noreferrer">GitHub required-check behavior</a>
and <a href="https://docs.github.com/en/enterprise-cloud%40latest/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets" target="_blank" rel="noopener noreferrer">available ruleset protections</a>.

On 2026-09-08 the user accepted closeout of the local implementation and UX,
while explicitly deferring the GitHub enforcement work above to avoid disrupting
concurrent projects and merges. The
[completed local record](../../../docs/ai/tools/flow-inspector/plans/completed/flow-inspector-phase-4-local-implementation-closeout.md)
records that boundary. The combined plan retains the unfulfilled mandatory-CI
criteria as deferred follow-up. Delivery remains unproven/blocked; this decision
does not weaken evidence admission or enable Phase 5/6. No GitHub protection,
workflow enforcement, version, tag or release is changed by closeout.

## Phase 5 Local Agent Trial

### Optional real-provider integration - bounded Sol acceptance

The board now distinguishes deterministic demonstration from an explicitly
authorized provider. An existing login alone never enables the provider option.
Offline adapter tests and no-model app-server preflight are reproducible without
consuming subscription quota. The user-authorized `gpt-5.6-sol` trial is recorded
in the [bounded completed record](../../../docs/ai/tools/flow-inspector/plans/completed/flow-inspector-phase-5-sol-local-integration-closeout.md).
Future provider execution still requires an explicit model, credential source
and usage allowance.

After that decision, create a non-secret authorization JSON inside the checkout:

```json
{
  "id": "<fresh UUID>",
  "actor": "local-developer",
  "adapter": "codex-app-server",
  "model": "<explicitly selected model>",
  "billing": "chatgpt-subscription",
  "maxRequests": 12,
  "expiresAt": "<explicit authorization expiry in ISO 8601>"
}
```

Start the local service with `FLOW_AGENT_AUTHORIZATION` pointing to that
repository-relative file, `FLOW_AGENT_EXECUTABLE` pointing to the approved
installed app-server binary, and `FLOW_AGENT_CREDENTIAL_FILE` pointing to the
existing credential file. Never put credential values in the authorization,
command line, task objective or source. The server creates an isolated transport
home and a read-only reference; OS containment prevents changing the original
credential. Keyring-only authentication and failed refresh under read-only
credentials are unsupported and must fail closed, without switching billing mode.
No additional package or CLI installation occurs. The inspected local interface
was Codex 0.153.4; PATH's older 0.40.0 CLI has no app-server support.

Choose **Authorized real provider** on the original supported step and delegate
the task. CLI/API requests use `adapter: "provider"`, `scenario: "task"`, and
`providerAuthorizationId` matching the service authorization. Resume keeps the
same task and uses scenario `task`; the adapter receives the previous verification
findings. The model emits only broker JSON, never direct source or shell effects.

The task panel and task JSON show each reserved adapter turn, owning attempt, terminal
observation and provider-reported tokens separately from unknown actual token
usage and cost. Reservations are consumed even on errors, missing usage or
interruptions. The adapter-turn ceiling (`maxRequests`) applies across tasks sharing that authorization in
the store, not merely one attempt. Internal HTTP/SSE requests and retries are
not independently counted or hard-limited: this installed app-server rejects
overrides of its built-in OpenAI provider. In-flight cancellation awaits local process
settlement, but does not promise remote computation or billing stopped. This
ephemeral interface has no independently queryable receipt: unresolved remote
requests or missing usage block further provider dispatch, including new tasks;
human handoff preserves the same evidence and candidate. No manual reconciliation
override claims settlement. Credential files, provider runtime directories and
temporary references are excluded from snapshots and package archives.

Run reproducible offline tests with:

```bash
node --test --test-concurrency=1 tools/flow-inspector/control-plane/__tests__/{agent-contract,agent-provider,agent-transport,agent-task,agent-verifier}.test.cjs
```

The real app-server preflight test sends only initialization, account status and
empty thread setup, with no credentials and no model turn. It is not real agent
acceptance. Keep live evidence, including a meaningful source change, failing
retained verification and correction, separate from these deterministic tests.

Activated independently on 2026-09-08 under
[Local Agent Execution](../../../docs/ai/tools/flow-inspector/AGENT_EXECUTION.md).
The earlier Phase 4 closeout did not activate agents; this later user decision
permits the bounded local trial while keeping all GitHub enforcement gaps open.

The executable adapter in this trial is a **deterministic demonstration**, not a
language model. It makes actual isolated source edits and runs real Factory
assertions. No provider, credentials, paid usage or external agent CLI is invoked.
Real provider selection and actual backend acceptance remain unfinished.

Start the server with `FLOW_PROOF_URL` as above. On **Transaction Atomicity**:

1. Select **Finalize transaction state**, expand **Flow verification**, then
   **Delegate selected step - local agent**. Enter the objective and exact allowed
   runtime files. The trial defaults to `packages/factory/src/data-transact.ts`.
2. Choose **Conforming change or correction** and **Delegate selected step**.
   The demo adds a reviewable comment to the isolated source. Expect execution
   `completed`, verification `passed`, work `needs-review`, delivery `not-delivered`.
   The accepted-source badges remain unchanged.
3. Choose **Inverse regression** and **Resume selected task**. The same generic
   replacement broker changes the actual inverse expression; `cancel.outcome`
   and `cancel.delivery` must fail. Choose correction and resume again. All six
   obligations recover, using the same cumulative three-attempt budget.
4. Start a separate **Scope refusal** demonstration. Its shell request is denied
   before execution. **Hand off to human** retains the contract, source, budgets,
   failures and audit. A new task is a new explicit human assignment; agents have
   no task-creation capability and cannot reset budgets by creating tasks.
5. Start **Tool limit** with two calls: the third read is refused. Start **Stall**
   and use **Cancel task**, or set a short elapsed limit to observe timeout.
   Stop, revoke, reload and select retained tasks. Resume preserves consumption;
   exhausted or revoked tasks cannot restart. Closing the service preserves
   partial work without applying it to your checkout.
6. **Review exact source changes** opens digest-checked before/after text.
   **Open task evidence and audit** includes task/attempt identities, source
   manifests, actual case results, report fingerprint and local artifact paths.
   Human review and any subsequent source application remain separate actions.

### Shared task API and CLI

All mutations use the existing loopback capability and local human actor.
`GET /api/tasks/<uuid>` reads the retained task, `/changes` reads exact candidate
changes, `POST /api/tasks` creates one assignment and
`POST /api/tasks/<uuid>/control` takes `{ "action": "cancel" }`, `stop`, `handoff`,
`revoke`, or `{ "action": "resume", "scenario": "repair" }`.
`GET /api/state` includes recent task summaries without recapturing source.
Only trusted service composition can register adapters or execution boundaries;
HTTP requests cannot select executable paths or grant capabilities.

Save a request JSON inside the repository. Obtain `contractDigest` and `revision`
from `/api/state`'s `contract.digest` and `mapping.revision`, respectively:

```json
{
  "requestId": "00000000-0000-4000-8000-000000000005",
  "stepId": "finalize-transaction-state",
  "objective": "Review inverse restoration against retained obligations",
  "allowedFiles": ["packages/factory/src/data-transact.ts"],
  "adapter": "demonstration",
  "scenario": "repair",
  "contractDigest": "<current accepted contract digest>",
  "revision": 1,
  "budgets": { "elapsedMs": 60000, "toolCalls": 20, "attempts": 3 }
}
```

Use a fresh UUID for a new human assignment; exact request replay returns the
existing task. These commands attach to the running board:

```bash
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 task-start tmp/task-request.json
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 task-show <task-id>
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 task-wait <task-id>
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 task-resume <task-id> regression
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 task-changes <task-id>
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 task-cancel <task-id>
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 task-handoff <task-id>
```

Direct CLI task-start/resume waits for settlement before releasing store ownership.
`task-wait` exits nonzero unless verification passed; a successful cancellation or
handoff command only acknowledges that action. Task records and isolated source
remain under `tmp/flow-inspector/runs/tasks/<uuid>/`.

### Measured guarantees and remaining boundaries

Supported source execution is macOS with the already installed `sandbox-exec`,
Node 24 and locked Vitest. Linux/Windows refuse task launch; Linux CI
runs portable contract/runtime tests and explicitly skips macOS OS integration.
Local macOS tests are required for containment acceptance, separately from PR CI.
Final candidate evidence identifies `macos-sandbox-no-fork`; earlier local trial
artifacts labeled `macos-sandbox` retain their original values and do not prove
the final no-fork boundary.
No package, environment tool, browser or provider is installed by these actions.

The broker permits only bounded reads/replacements/finish. Verification denies
network, shell and all child-process creation, including detached Node successors.
Vitest runs in one sandboxed Node process with one worker thread and native Node
24 TypeScript transformation; source/assertions are OS read-only. Only attempt scratch and
report output are writable. Runtime directory metadata/listings, ancestor package
metadata, required system libraries and localhost resolver files are readable;
this is not a promise to hide all host metadata. Ambient secrets are not inherited.
Elapsed time, tool calls, attempts and service concurrency are enforced. CPU,
peak memory, token and cost hard limits are unsupported; token/cost values are
unknown and admission rejects requests requiring them.

This is **not an independently protected verifier**. Tests and candidate runtime
execute in a local test process; these cases do not prove tamper-proof evidence
against arbitrary hostile JavaScript or the OS account owner. A passing candidate
requires human review and never grants accepted-baseline, merge or publication
authority. Stronger verifier/issuer guarantees remain in the deferred Phase 4
requirements and cannot be inferred from this sandbox trial.

Run the permanent portable and OS cases, then the original board suite:

```bash
node --test --test-concurrency=1 tools/flow-inspector/control-plane/__tests__/{agent-contract,agent-task,agent-verifier}.test.cjs
FLOW_PROOF_URL=http://127.0.0.1:4319 FLOW_PROOF_BROWSER_CHANNEL=chrome node --test --test-concurrency=1 tools/flow-inspector/control-plane/__tests__/board*.test.cjs
```

Browser artifacts include exact task state, regression/recovery details and narrow
handoff screenshots under `tmp/flow-inspector/visual-review/`. There is no claim
of saved supervision time or reduced cost without a measured comparison period.

### Replay retained real-provider acceptance without model usage

After the authorized task has completed its failure/correction and cancellation
checkpoints, the formal browser replay reads retained server evidence only:

```bash
FLOW_PROOF_URL=http://127.0.0.1:64225 \
FLOW_PROOF_BROWSER_CHANNEL=chrome \
FLOW_LIVE_PROVIDER_TASK_ID=4ef0b75b-ac23-43a0-8de7-4d4900daa007 \
FLOW_LIVE_PROVIDER_CANCEL_ID=34586650-4fc6-4fb9-9368-f2a3e41b74ca \
node --test --test-name-pattern='retained live provider evidence' tools/flow-inspector/control-plane/__tests__/board.test.cjs
```

This requires the original retained task store and a running local server; fresh
clones do not contain live records or credentials. The test validates the two
attempts, all six obligations, review-only candidate source, unknown cancelled
usage, Board/API/CLI identity and unchanged request counts, then saves screenshots
and `review.json` beneath `tmp/flow-inspector/visual-review/provider-live-*`.
It does not dispatch, retry, reconcile or cancel provider requests. Ordinary CI
skips this explicitly selected live-record replay and runs offline contracts.

### Verification panel readability

All verification disclosures share one responsive presentation: separated
section headers, full-width labeled controls, wrapping action groups and
readable source/status blocks. This presentation does not alter operation
permissions, evidence, task state or baseline acceptance. The formal Board
readability case checks desktop and narrow panels and visits every catalog
entry; it never dispatches a model request.

Disclosure titles remain unfilled on pointer hover. Keyboard focus retains a
visible outline; current-page, selected-card and failure indicators continue to
communicate their existing states. Standalone entries embed the same viewer style.

## Bounded GitHub candidate review

The [PR Review contract](../../../docs/ai/tools/flow-inspector/PR_REVIEW.md)
selects one local human and one GitHub repository. Use installed authenticated
`gh`; no provider authorization or model request is needed. The service selects
the destination, never the candidate or HTTP request:

```bash
FLOW_PROOF_URL=http://127.0.0.1:4318 \
FLOW_REVIEW_REPOSITORY=karote00/asyra FLOW_REVIEW_BASE=main \
node tools/flow-inspector/control-plane/cli.cjs serve
```

Use a free port and preserve every other worktree/server. Create a deterministic
candidate using the existing demonstration controls, or select a retained task
whose captured inputs still match the base. A demonstration is not model evidence.
Do not delete an unresolved provider record or create a new store to unblock it.
GitHub review configuration grants no provider dispatch authority.

1. Select **Finalize transaction state**, open **Flow verification**, and choose
   the existing candidate under **Retained step tasks**.
2. Open **Candidate GitHub PR review** and **Prepare PR preview**. The broker
   validates source, all retained local obligations, accepted revision, a clean
   checkout and the remote base's captured inputs. Preparation creates no remote
   objects. A differing source closure or dirty checkout refuses delivery.
3. Review the exact repository, base SHA, branch, all delivery files, title and body.
   The trusted owner prepares a patch Changeset for the selected step's primary
   captured public package separately from candidate source evidence. Its package
   ownership, reason, exact content and metadata validation appear in
   **Trusted owner Changeset**. Dependency packages do not become delivery
   owners; requests cannot select arbitrary packages, release types, summaries
   or paths. Metadata changes invalidate confirmation.
   Open the frozen source diff and local evidence links. Check the explicit
   confirmation only when this exact preview is approved, then select
   **Create confirmed PR**. Branch and PR creation stay in the trusted
   adapter. No source is applied to the checkout.
4. **Refresh GitHub review** reads the current PR and HEAD-bound checks.
   `submitted-for-review`, local verification and GitHub checks are separate;
   closed, merged and changed HEAD observations never accept a baseline.
5. An uncertain timeout stays uncertain. Refresh queries the deterministic branch
   and PR identity; a missing result cannot prove failure and cannot authorize
   another create. Definite no-effect authentication/permission/rate-limit errors
   allow an explicit confirmation retry after the operator resolves the cause.

The same capability and durable record serve Board, API and CLI:

```bash
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 pr-prepare <task-id>
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 pr-show <task-id>
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 pr-confirm <task-id> <preview-digest> confirm
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 pr-refresh <task-id>
```

`GET /api/tasks/<uuid>/review` returns the retained record without GitHub I/O.
`POST` at the same path accepts `{action:"prepare"}`, `{action:"refresh"}` or
`{action:"confirm",previewDigest:"...",confirm:true}`. Unknown fields reject.
No repository, base, command, credential or candidate path can be supplied there.
Records and audit live in the existing store's `reviews/` directory. Ordinary
reads reuse admitted records; explicit refresh does bounded GitHub reads. Large
truncated tree/check inventories fail visibly rather than pretending completeness.

Run `pr-review.test.cjs`, `github-delivery.test.cjs`, `operations.test.cjs` and
`board.test.cjs` under the existing formal harness. Offline GitHub transports
are fixtures; they do not establish live GitHub acceptance. The live acceptance
case requires a separate exact preview and user confirmation. Required-check
protection, independent verifier/issuer, model reconciliation, ticket/team work,
hosting and standalone dynamic installation remain deferred. The package records
a patch Changeset outside the Framework bulk-release allowlist.

New source capture retains the unchanged bytes-only `runtimeSource` format 1
and a separate `runtimeAuthority` format 1. Authority is derived from the
admitted step owners and actual public workspace manifests, includes each
step's transitive `workspace:*` dependency closure, and drives exact generated
source aliases. Candidate, retained task, service, target, review, API, CLI and
Board consumers carry its version and digests without rebuilding it. Historical
records without authority stay on the fixed Factory runtime and cannot acquire
new package scope during reload.

## Flow targets and bounded work

On **Transaction Atomicity**, select a card, expand **Flow verification**, then
**Flow targets and work decomposition**. This manages development commitments,
not conformance. Each goal binds a concrete registered flow, a retained target
contract digest and the currently accepted baseline revision. The two existing
Factory flows each have three obligations; a target with more obligations must
first have its contract admitted through the existing contract-evolution preview.
Prepared candidates may be selected without accepting them as a new baseline.
Reload the Board after preparing a new contract revision to load its catalog.

1. Choose the target contract revision and flow, enter the development objective
   and explicit reason, then **Create flow target**. All obligations start pending.
2. Open **Work editor and revision preview**. Choose a step, select its promised
   obligations, enter the exact scope and runtime files. Add prerequisite work
   and the required handoff when applicable. **Add work to revision draft** stages
   one work item. Repeat for the other responsibilities.
3. Review the draft and pending inventory, provide a decision reason and select
   **Save scope revision**. Missing coverage, overlap and cyclic or unknown
   prerequisites reject the complete decision. Nothing is silently discarded.
4. For independent work, first **Run all flows** and select that completed baseline
   proof. **Prepare task from this promise** durably reserves its source and task
   UUID. For dependent work, assess the saved allocation on the integration source,
   select that retained assessment, then use **Prepare task from assessed
   prerequisites**. The service requires passing accepted preservation, the exact
   work and its prerequisites; the Board forwards only the assessment id. Both
   actions fill the existing task-admission controls with the exact step, objective,
   files and work binding. Review those controls and explicitly launch the existing
   deterministic demonstration if desired. Neither button dispatches a model. The
   strict all-flow candidate verifier is unchanged and can refuse partial
   contributions.
5. For historical independent tasks, under **Connect an admitted task**, select the saved work and an existing task,
   enter the decision reason and **Link exact task**. Objective, step, files,
   retained obligations and accepted baseline must match. Linking neither starts
   execution nor enlarges scope. Multiple tasks and their attempts and retained
   PR records appear under **Task, attempt and PR observations**.
6. To revise a promise, return its obligations to pending in the draft and add a
   new work item with the changed promise. Update dependent handoffs explicitly.
   Save a new revision; old task links, commitments and failures remain under
   **Revision decisions and historical commitments** and the complete audit link.
   A stale editor is rejected even after refreshing observations. **Reload saved
   revision into editor** explicitly replaces the local draft with saved state. The
   Board regression in `__tests__/board-target.test.cjs` waits for the refreshed
   record and its audit before asserting the displayed revision, then verifies
   that an unchanged draft still submits its original revision and is rejected.
   CI runs `board*.test.cjs` in its own job, independently of Design E2E.

A work item with prerequisites shows `blocked`; prerequisites show `unconfirmed`
until an exact assessment-bound admission is retained. That admission changes the
work to `pending` and its prerequisite projection to `passed`, while the work and
whole goal remain pending until their separate evidence and integration owners
complete. Candidate success or a merged PR alone changes none of these states. A
target does not retire accepted obligations, accept a baseline, reconcile provider
requests, skip CI or combine passing checks from different source identities.

### Target API and CLI

Use the same running service URL and local mutation capability as other actions:

```bash
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 targets
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 target-decide tmp/target-request.json
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 target-show <target-id>
```

`GET /api/targets` returns saved target summaries and the retained contract catalog.
`GET /api/targets/<uuid>` returns the complete target, every decision, current
allocation and original task/attempt/PR observations. `POST /api/targets/decide`
takes exactly the same request JSON as `target-decide`; the body limit is 128 KiB.
All writes require the existing capability. Nothing executes from a target read.

Create request (replace UUID and digest placeholders using the catalog/state):

```json
{
  "action": "create",
  "requestId": "<fresh UUID>",
  "expectedRevision": 0,
  "reason": "Define this bounded development target",
  "flowId": "deferred-publication",
  "targetRevision": "<retained contract digest>",
  "acceptedBaseline": { "revision": 1, "contractDigest": "<accepted digest>" },
  "objective": "Develop deferred publication behavior",
  "works": [
    {
      "id": "<fresh work UUID>",
      "title": "Journal isolation",
      "stepId": "record-reversible-journal",
      "obligationIds": ["deferred.snapshot"],
      "scope": "Preserve the captured journal before commit",
      "allowedFiles": ["packages/factory/src/data-transact.ts"],
      "prerequisites": []
    }
  ],
  "pending": ["deferred.outcome", "deferred.delivery"]
}
```

A prerequisite is `{ "workId": "<work UUID>", "handoff": "<required behavior>" }`.
A `revise` request replaces the allocation using `targetId`, a fresh `requestId`,
`expectedRevision`, `reason`, `objective`, `works` and `pending`. It cannot change
flow, target revision or accepted baseline. A work UUID freezes its promise;
changed unadmitted promises use new UUIDs. Once admitted, a commitment cannot be removed or replaced by an allocation revision. Omit `taskIds` in allocations: linking is a separate
`link` decision with `targetId`, `requestId`, `expectedRevision`, `reason`,
`workId` and `taskId`. A task cannot be reassigned to another commitment.

Exact request replay returns the original revision. Conflicting reuse or stale
revision writes fail without mutation. Decisions and state are atomic in
`tmp/flow-inspector/runs/targets.json`, under the existing service store lock;
older stores without that file start with no targets. Attempts, PR records,
provider reservations and accepted history retain their original stores and
identities. Never reset a store to bypass unresolved provider dispatch.

Permanent `flow-target.test.cjs`, CLI and Board cases cover this slice. The
three-work-plus-pending case uses a structurally admitted four-obligation offline
contract, not invented Factory evidence. The browser test uses actual local
candidate verification on macOS and an explicitly offline GitHub adapter; its
PR observations make no external requests. Complete one-source integration and
explicit target-baseline acceptance use the separate action below.

### Assess and accept an integrated target

`target-assess <request.json>` registers real accepted and candidate proof
producers for one saved allocation. New records use format 2: `targetContract`
covers every candidate obligation at the selected source in addition to accepted
preservation, work/prerequisite and integration results. An eligible result is
read-only and does not change accepted history.

After reviewing the exact source tuple, target/base/review pins, complete
candidate result, every work and prerequisite, empty pending inventory and
passing integration, submit the separate action:

```json
{
  "requestId": "<fresh UUID>",
  "targetId": "<saved target UUID>",
  "assessmentId": "<completed current format-2 assessment UUID>",
  "reason": "Accept this exact integrated target source",
  "retirement": []
}
```

```bash
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 target-accept tmp/target-acceptance.json
```

The HTTP equivalent is capability-authenticated `POST /api/targets/accept` with
the same body. The Board requires the same explicit assessment selection, reason
and **Accept integrated target baseline** button. `contract-accept` refuses a
review pinned by a target; eligibility, refresh and ordinary target actions do
not accept it. Exact authorized replay returns the retained decision without
source work or another revision. Conflicting requests, format-1 history, stale or
incomplete evidence, unavailable source authority and failed persistence cause
no baseline mutation.

The full-runtime product fixture exercises this action with actual captured
public package behavior from Factory, Collaboration and UI Context. It retains
separate local Git commits for each owner, an allocation with the first two
works plus pending UI obligations, accepted and integration regressions, a
revert, a stale advanced source and one complete same-HEAD integration. The
successful record is read identically through the service, loopback
`/api/target-assessments/<id>` endpoint and attached CLI before the CLI submits
the explicit acceptance request. External PR state or checks are rejected as
assessment input; existing offline GitHub adapter lifecycle tests remain
display and delivery observations only. This fixture creates no external PR
and makes no live GitHub acceptance claim.

### Admit work before execution

For independent work, after `verify` passes all six obligations, use its returned
attempt UUID as `sourceAttemptId`. Submit this decision with `target-decide` or
`POST /api/targets/decide`:

```json
{
  "action": "admit",
  "targetId": "<target UUID>",
  "requestId": "<fresh admission UUID>",
  "expectedRevision": 1,
  "reason": "Freeze this work against the reviewed baseline source",
  "workId": "<work UUID>",
  "taskId": "<reserved fresh task UUID>",
  "sourceAttemptId": "<completed baseline proof UUID>"
}
```

For work with prerequisites, omit `sourceAttemptId` and provide the exact retained
assessment instead:

```json
{
  "action": "admit",
  "targetId": "<target UUID>",
  "requestId": "<new admission UUID>",
  "expectedRevision": 1,
  "reason": "Consume assessed prerequisites on this source",
  "workId": "<dependent work UUID>",
  "taskId": "<reserved task UUID>",
  "assessmentId": "<target assessment UUID>"
}
```

Use the target's actual current revision. Admission increments it and appends
immutable audit without running a candidate. Independent admission requires a
complete passing baseline proof from this store, matching accepted revision and
contract. Dependent admission resolves the selected completed assessment from the
service and requires the same actor, target, allocation, accepted and verification
pins, passing accepted/work/prerequisite results and currently registered source.
It pins both HEAD and source digest plus the assessment/allocation identity. Startup
cross-checks that persisted source against the authoritative assessment runtime.
Every dependent task start also requires the exact registered source authority; the
admission revision itself may make the assessment historical, while source-task
revocation or source retirement blocks execution. A PR merge, green check, task
result or client-supplied verdict is not prerequisite evidence. Whole-target
integration and baseline acceptance remain separate.

Then use the existing `task-start` request, setting `requestId` to the reserved
`taskId`, exact step/objective/files from the work, and this additional field:

```json
{
  "workBinding": {
    "targetId": "<target UUID>",
    "workId": "<work UUID>",
    "admissionId": "<admission requestId>"
  }
}
```

The task owner checks admission before capture, compares captured source before
any operation, and rechecks on resume. Source mismatch preserves the rejected
snapshot; restoring the promised source permits an explicit retry of the same
request. Do not change scope or invent another passing source label to bypass it.
An existing linked task may be explicitly admitted using its existing task UUID
and original source proof. Its historical request remains unchanged. Unlinked
legacy tasks retain the original behavior.

`target-show` and the Board display a separate bounded `assessment`: pending
before execution, unknown for unavailable evidence, failed for a failed admitted
task, passed only when all its admitted tasks' latest strict all-flow verdicts
pass, and stale when that pass belongs to an older accepted baseline. Failures
from another admitted task are not erased by a new passing task. All task and
attempt identities remain available; different sources never aggregate into a
target pass. The target stays pending and baseline acceptance remains separate.

The original target/work decomposition and new admission browser cases use the
same `FLOW_PROOF_URL` contract and cover desktop, tablet and narrow detail views.
No new model request, candidate PR, prerequisite issuer or protected integration
verification is required for these deterministic formal fixtures.

### Prepare an assessed bounded work review

After a task-source target assessment completes, select the same task in the
Inspector and open **Candidate GitHub PR review**. Choose its exact retained
assessment and use **Prepare bounded work preview**. This path permits a passing
bounded work result with accepted preservation while the original candidate remains
failed and the whole target remains pending. The preview states all three outcomes;
it does not claim full-flow verification or accept a baseline.

The matching attached or direct CLI command is:

```bash
node tools/flow-inspector/control-plane/cli.cjs --url http://127.0.0.1:4318 pr-prepare-scoped <task-id> <attempt-id> <assessment-id>
```

The HTTP action is `POST /api/tasks/<task-id>/review/scoped` with exactly
`{ "attemptId": "<attempt-id>", "assessmentId": "<assessment-id>" }` and the
existing loopback capability. Preparation creates no branch or PR. Inspect the
complete preview, source difference, trusted Changeset, bounded work result and
integration result before using the existing explicit confirmation. A stale target,
new attempt, changed assessment, revoked task or unavailable source requires a fresh
eligible assessment and preview; the service never selects a replacement.

### Design Playwright result ingestion

The existing functional shell owns original-report capture and finalization for
both local execution and CI. It captures source before build/setup, retains
observations even on failure, preserves termination/failure status, and copies
functional attachments before the separate status-toast invocation clears the
Playwright output directory. It performs no extra diagnostic test run.

Stage A maps 412 exact Chromium identities: the six existing deletion cases retain
`design-deletion` / `delete-selected-element`; 405 other functional cases and one
isolated status-toast case use `design-functional` with 32 reviewed responsibility
nodes. The product-owned manifests declare exact file, full title, project and
implementation entries. Conditional/skipped cases remain unverified; the five
existing expected gradient failures remain failed observations. Foreign, renamed,
ambiguous and source-stale identities remain explicit. A passing sibling cannot
clear another case; history is never remapped. These observation contracts cannot
run through the Vitest proof dispatcher.

Run the original functional command once:

```bash
E2E_SUITE=functional bash scripts/run-e2e.sh
```

The script creates a unique report path under `tmp/flow-ci/`. To select an explicit
path, set `FLOW_CI_REPORT` to a fresh repository-local JSON path. The status report
uses the same name with `-status.json`. Do not wrap the script with another
`begin`/`complete` pair. For an independently owned original invocation, the
adapter accepts `begin <report-path> functional|status` before execution and
`complete <report-path>` afterward; the selected source must match its actual
Playwright configuration.

Inspect each returned observation UUID with `cli.cjs test-results <run-id>`, or
open `/design-functional` or `/design-deletion` on the existing Board. Source,
implementation paths, original assertion/stack, runner attempts, artifacts and
rerun context come from the same immutable record exposed by API and CLI. A
failed test selects its recorded responsibility, not an inferred root cause.
Recovery clears only cleanly rerun cases; other failures and history remain.

Permanent original-owner fault/recovery proofs run explicitly at the complete
stage checkpoint, using isolated source copies and unchanged product assertions:

```bash
FLOW_DESIGN_OWNER_PROOF=true node --test tools/flow-inspector/control-plane/__tests__/playwright-results.test.cjs
```

The full original functional-command proof is separately enabled with
`FLOW_DESIGN_FUNCTIONAL_PROOF=true`. Both gates preserve runner limits and process
ownership. Their default skipped state is not passing runtime evidence. Existing
control-plane and Board regression commands remain applicable.

CI uploads `design-observations-<run>-<attempt>` with a seven-day retention period.
Download that artifact into the repository root, preserving its directory layout,
so JSON records and their UUID-owned attachment directories are under
`tmp/flow-inspector/test-results/`. The existing reader can then inspect them;
this does not authenticate downloaded evidence or accept conformance. Recorded
architecture versions must match the canvas to select a node. Retained attachment
paths and SHA-256 digests are shown in the detail panel. No automatic GitHub
fetch, remote command execution or delivery policy is added.

Reports are bounded to 4 MiB (32 MiB for collaboration); localized records
retain their existing 32 MiB limit, with over-budget results explicitly unavailable; attachment copies are bounded to 64 MiB each and
256 MiB per observation. Missing, unsupported or oversized input produces an
explicit issue, never a passing result. Original producer reports and test-results
are also uploaded, including when observation ingestion cannot admit them.
Attachment paths outside the producer output directory or through symlinks are
not read. Inline attachment bodies remain in the original JSON. Completed records
and copied attachments survive later test-results cleanup.

### Stage B - Collaboration and selected shared Framework scope

The original collaboration configuration has 17 Chromium identities: 14 ordinary
cases and three original high-detail/media opt-ins. All map to five declared
operation nodes. Opt-in skips are unverified, not passes. The original command
captures its own source/manifest before running and finalizes the same report:

```bash
yarn workspace @asyra/asyra-design test:e2e:collaboration
```

Its test-only readiness observation attaches the actual document, room and actor
identity with the invocation UUID, test ID, project and retry. Missing or foreign
attachments cannot clear a failure. An operation is an investigation entry point,
not proof of which participant caused the failure. CI archives the original
report, context, observations and Playwright output even when the command fails.
The producer report limit is 32 MiB; the stored observation remains bounded at
32 MiB after normalization. Over-budget evidence stays explicitly unavailable;
the original producer file is not modified. Existing functional/status limits
and attachment guards remain unchanged.

Seven selected Framework configurations cover 87 original cases: Factory
publication 9, Factory History 14, Render viewport 6, Pixi navigation 27, Preset
navigation 11, Preset coverage 16 and Agent recipe 4. These are bounded contracts,
not universal package or dependent coverage. Only original observed failures
color nodes; a shared dependency never marks passing or unexecuted consumers
failed. Partial recovery changes only rerun cases and keeps immutable history.

The permanent stage tests support focused, explicit proof execution:

```bash
FLOW_COLLABORATION_PROOF=true node --test tools/flow-inspector/control-plane/__tests__/collaboration-results.test.cjs
FLOW_SHARED_FRAMEWORK_PROOF=true node --test --test-name-pattern='complete selected Framework' tools/flow-inspector/control-plane/__tests__/collaboration-results.test.cjs
FLOW_COLLABORATION_FULL_PROOF=true node --test --test-name-pattern='complete original collaboration command' tools/flow-inspector/control-plane/__tests__/collaboration-results.test.cjs
FLOW_PROOF_URL=http://127.0.0.1:4318 FLOW_COLLABORATION_SHARED_PROOF=true node --test --test-name-pattern='one shared Factory fault' tools/flow-inspector/control-plane/__tests__/collaboration-results.test.cjs
```

The last proof applies one isolated Factory fault, runs the unchanged Framework
and collaboration assertions, compares Board/API/CLI evidence, and demonstrates
independent recovery and historical failures. It owns and closes its local
services. Original product assertions and runtime sources are not weakened.
After A/B acceptance, the agreed localization scope closes. Optional Stage C
command buttons/comments require a separate request.


## Repository CI artifact identities

The repository aggregate command supplies `ARTIFACT_APPS` from
`scripts/production-artifact-targets.mjs` to `aggregate` as its fifth argument.
The evaluator checks selected identities against that registry and exact scope
agreement; it does not maintain a second App allowlist. Module loading remains
independent of the repository scripts so installed consumers can supply their
own registry. Without a registry, nonempty artifact selections remain unverified.
Missing, failed or skipped selected producers cannot satisfy admission.

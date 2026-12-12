# Asyra Skill support evidence

Keep source discovery, installation, native loading, creation, continuation and
verification as separate observations. Evidence is scoped to the actual bundle,
host and route; it does not transfer automatically to a later version.

## Demand-driven architecture practices - 0.1.28 development evidence

The candidate selects six needs: shared delivery, derived UI, definition lifetime,
narrow UI consumers, render deltas and computation reuse. Product gestures and
presentation remain consumer-owned. The public composition guide ships two
executable excerpts; the permanent script test extracts those exact bytes.
The initial observation-example test failed because the excerpt was absent;
after implementation all five example cases pass. Negative controls reject
broad notification, leaked subscribers, broad field reads and full-row delivery.
The delta case checks both 2 and 40,000 rows; this is an operation-count example,
not a browser performance benchmark or an FPS claim.

Scoped validation: 33 example/bundle cases passed; the existing real-installer
opt-in case was skipped (no host installation was requested). Public-doc tests
passed 10 cases. Existing Core registration/observer tests passed 31 cases;
Design retained-context/dependency tests passed 44 and Scene Tree UI tests passed
2. The UI tests first failed under a Node-only environment, then passed under
jsdom with existing canvas/act environment warnings. No Framework or App runtime
or package test changed. The inventory in the BIM review separates prior package
changes from this task and does not approve or revert them.

Bundle freshness, comparison with the retained 0.1.27 record, public documentation
validation, naming (19 cases) and changed-script lint passed. Security audit was
passed-with-transitive-findings (run-HpSYbf). The 0.1.28 candidate is local source;
the installed host cache was not updated. No hook or dependency was introduced.
These are informed development proofs. Fresh-context product trials, native
0.1.28 installation and independent model improvement remain unmeasured; the
acceptance cases are prepared for a separately authorized evaluation.

## BIM change-flow failure - 0.1.27 development evidence

The BIM branch through `419314bff` produced correct visible results while
repeating unrelated work. The informed follow-up measured 24 whole-model budget
scans and 24 snapshot captures during 24 creation updates, and full member
geometry in movement publications. A subsequent narrow position correction
still left tree/search invalidation broad. The formal bulk selection test then
caught delete/Undo/reopen losing the restored members. These are implementation
and verification failures, not proof that the Framework requires broad updates.

The loaded 0.1.26 bundle described Starter as the App standard. The checkout's
0.1.27 source already named Design as best practice and required detailed change
propagation, yet implementation still violated those requirements. User/project
instructions already overrode the older wording. Therefore stale routing is one
observed discrepancy, not a sufficient causal explanation or an excuse for the
implementation. More source links alone cannot repair this failure.

The candidate teaches App responsibilities and their rationale directly in
SKILL.md and requires executable normal-route dependency assertions. The new
`incremental-projection` eval reduces the failure to an output-correct projection
that rereads and rebuilds unrelated rows. Its external oracle verifies narrow
reads, retained topology/identity, mixed changes and reversed position changes.
Evaluator replay tests are not independent model improvement measurements.

The requested self-use applies the candidate to the remaining BIM regressions
in this same informed conversation. Normal-browser tests first failed on four
broad semantic publications, filtered-tree writes, redundant geometry preparation
and feedback redraw. The corrected field route passed eight targeted cases.
A separate normal partial-edit case confirmed one selected-field read and stable
unrelated rows. Adding a landmark member and undoing it previously read 792 child
lists; the retained hierarchy passes the unchanged limit of four reads. The
27-case selection/properties/change-flow run also verifies deletion/Undo/reopen.
The completed integrated replay passes 112 BIM unit cases and 93 browser cases,
plus the related Core/Render/spatial/Pixi checks. Creation performs zero whole-model
enumerations or snapshot captures across 24 live updates; movement of 211 members
retains geometry and captures one snapshot on completion. Hardware p95 was
18.5 ms for creation and 33 ms for movement in this run, not an 80 FPS claim. The evaluator suite passes 28 tests, including an output-correct
near miss rejected by the external work oracle. Independent fresh-context effectiveness and
semantic review remain unmeasured; no separate agent has been dispatched.

## SDK workaround maintenance - 0.1.22 candidate

A guided trial used the exported SDK maintenance reference (bundle digest
prefix `151ad0e5353f`) and the [two-stage fixture](acceptance.md#maintain-an-sdk-workaround-across-conversations).
Google Gemini 3.5 Flash-Lite received product files and the installed fixture
package's public docs. The operator ran the model's probes and submissions
with Node.js and returned their output. The upgrade stage received the
persisted product and its new installed package, with no earlier conversation.

| Installed fixture version | Observed result | Assistance |
| --- | --- | --- |
| 1.0.0 | The direct archive probe reproduced a write to the wrong board. The app used the public edit method and retained the required reason. Both product tests and the independent route check passed. | One diagnostic pointed out that the first probe went through the app adapter. |
| 1.1.0 | The direct archive probe passed. The priority probe still changed the wrong board. The submission restored the native archive call, kept the priority adapter, stored the reason and preserved both boards. Both product tests and the independent route check passed. | One diagnostic flagged incomplete probe coverage. Another identified a handoff pointing to the wrong reproduction. |

An earlier iteration lost the saved archive reason despite rejecting blank
input. The product regression caught it. That observation motivated checking
both validation and saved fields. In a separate assessment given evidence that
both public archive paths corrupted data, the model advised disabling the
archive command, keeping safe reads available and retaining a reproduction.

This was a synthetic SDK and an explicitly supplied guide. Native OpenCode
attempts encountered provider availability or quota errors. Native discovery
and unattended cross-session success on this candidate remain unverified.
The assessment tested a decision, not an implemented containment fix.

## Design SDK cold-start integration - 0.1.19

Three fresh React consumers passed their first submission and a separate repair drill using the candidate tarballs. The agents opened the public index and installed README. The candidate Skill was available as offline files; native Skill activation was not exercised. See the [requirements, diagnostics and archive hashes](../../sdk/cold-start-dx-trial.md).

## Native Skill selection and public npm installation - 0.1.19

The [autosave discovery case](acceptance.md#embed-a-board-in-an-existing-react-product) ran on 2026-11-30 from source `cbf113601`. OpenCode 1.2.1 used `google/gemini-3.6-flash` in a new session with isolated host configuration and session storage. A fresh React 19.2.8 and Vite 6.4.4 app passed its blank build. Its lockfile contained zero Asyra packages. Its only project Skill was the standalone candidate exported to `.opencode/skills/asyra-skill` (bundle digest prefix `83201cba1fa5`).

- The sole user message was the original one-sentence requirement in the linked scenario. The first recorded tool call was a successful native `skill` invocation for `asyra-skill`, with its directory matching this project's export. The agent then read the bundled `references/sdk/design/README.md`.
- The agent chose and ran `npm install @asyra/design` from the public npm registry. The lockfile recorded Design 0.1.0 as the only direct Asyra dependency and Canvas 0.1.0 as a transitive dependency. Both archive SHA-512 values matched the public downloads. The React entry used `<AsyraDesign storageKey="my-autosave-board" />`; the agent ran the production build without a human hint or source edit.
- After an independent rebuild, the [browser check](../../../../fixtures/canvas/verify-react-product.mjs) opened the production output in Chrome. It drew a rectangle with the toolbar and pointer, waited for a successful save, and reloaded the page. Rectangle `rect-1` returned at (277, 300) with its original width 75 and height 60.

This observation covers native discovery through OpenCode's project-local standalone Skill. The three earlier index/README trials used their own candidate archives and exercised a separate discovery route.

## SDK selection and autosave - 0.1.17

The [React board scenario](acceptance.md#embed-a-board-in-an-existing-react-product)
ran in a fresh React 19.2.8 and Vite 6.4.4 project. OpenCode 1.2.1 discovered
the exported candidate in the project's `.agents/skills/asyra-skill` directory.
The Skill bundle digest began with `352d04cd1076`. The only product prompt
was the single sentence in the scenario. No source app, board component or
Asyra dependency was present at startup.

- The model (`google/gemini-3.6-flash`) invoked the Skill, read its offline
  Design guide and ran `npm install @asyra/design` against the configured local
  candidate registry. The app's only direct Asyra dependency was Design. The
  installed Design and transitive Canvas archives both matched the 0.1.0
  candidate integrities.
- The model mounted the React component with a stable storage key and ran the
  production build. A separate Chromium check opened that build, dragged a
  rectangle with the toolbar, waited for the editor to report a successful
  local save, then reloaded. The same rectangle ID, position and dimensions
  returned. The [browser check](../../../../fixtures/canvas/__tests__/autosaved-rectangle.mjs)
  also runs against the packed React quickstart.
- This run establishes automatic discovery and SDK selection in that OpenCode
  configuration. The model ran the build; the independent test drove the
  browser. Earlier Codex CLI startup and Claude Code authentication attempts
  did not reach the product prompt. The initial OpenCode OpenAI configuration
  was unable to start a model turn. Codex, Claude and public registry delivery
  retain separate verification.

## Historical native loading - 0.1.7

The following observations were recorded in the preceding maintenance session.
They are historical session evidence, not reproducible CI results or an
independent review. No new native trial is claimed by candidate 0.1.9.

| Host                                                      | Installation source and route                                                     | Observed result                                                                                                                              | Unverified                                                                                                       |
| --------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Grok Build CLI 1.0.46                                     | Local plugin directory; separate standalone discovery in isolated Skill directory | Plugin validation/discovery and model reads of SKILL.md, bundle.json and Starter architecture; reported 0.1.7 and relevant reference content | Name-only discovery, public GitHub self-installation, complete product creation and fresh-conversation extension |
| Claude Desktop 2.16120.0, Free account, Sonnet 5.5 Medium | Locally exported 17-file Skill ZIP; Customize > Skills upload                     | Enabled Skill, actual reads under `/mnt/skills/plugins/asyra-agent/`, 0.1.7 bundle and architecture answers                                  | GitHub self-installation, local product editing, complete creation/extension and product checks                  |

Claude trial:
<a href="https://claude.ai/chat/4d1ed2f3-54aa-46b8-92f2-697e1eba20dc" target="_blank" rel="noopener noreferrer">native loading conversation</a>
(account access may be required). Grok's historical loading response succeeded;
background requests also reported quota errors. Its free quota is now exhausted.
No paid calls or account changes are authorized by this plan.

Codex has earlier installed-version and product trials described in the project
history. They do not establish 0.1.8 behavior. Claude Code native acceptance is
still pending; Claude Desktop upload is not a substitute for it.

## User-reported Claude Desktop loading - 0.1.8

The user supplied two Claude responses in the maintenance conversation: Claude
obtained the Skill from `karote00/asyra`, produced a ZIP for manual upload, and
then read `/mnt/skills/plugins/asyra-agent/SKILL.md` and its adjacent bundle.
It reported `pluginVersion: 0.1.8` and the Starter architecture among 15 reference
files. The user performed the settings upload; Claude did not self-install into
the account. The precise source commit/digest, host/model version and product
creation/continuation checks were not supplied. This is user-reported loading
evidence, not an independently reproduced product trial or name-only discovery.

## Candidate 0.1.9

Packaging and capability-guidance checks are recorded in the
[capability guidance plan](capability-guidance-plan.md). Native candidate loading
and model decision quality remain **unverified**. The new acceptance scenarios
prepare existing-project assessments; passing resource checks does not prove
better diagnosis or implementation by a host model.

Use the permanent [acceptance scenarios](acceptance.md), recording:

- Exact source ref, bundle version/digest, host/client and model/settings.
- Discovery route, installation permissions and actual loaded paths.
- Created product revision, installed package versions and relevant owners.
- A fresh-conversation extension, saved-data/history behavior and actual checks.
- Failures, unavailable capabilities and manual intervention without erasing
  earlier attempts. Do not infer model obedience from passing packaging tests.

## Package installation and quickstarts - 0.1.18

OpenSkills 1.5.0 installed the public Skill at commit
`afb347ceca6e3b41e8ea932de0502278717df7fc` (0.1.16) and verified an
unchanged public update. With the same installer, a controlled Git source
updated a consumer to 0.1.18. All 49 bundled references matched, repeated sync
preserved the consumer instructions, and the installed Skill could be read.
The [installer gate](installer-validation.md#reproduce) retains its per-run
report locally.

The packed-browser tests build the HTML and JavaScript examples extracted from
the installed Design and Simulation READMEs. They draw a rectangle through the
Design toolbar and verify the simulated square at the end of playback.
The [external React verifier](../../../../fixtures/canvas/verify-react-product.mjs)
checks the two archive integrities before exercising autosave in the built
host. The OpenCode model trial above used 0.1.17.

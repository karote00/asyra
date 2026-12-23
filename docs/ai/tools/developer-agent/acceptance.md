# Asyra Skill acceptance scenarios

These are permanent manual product trials for the installed candidate. They are
not packaging assertions or evidence that a model has already complied. Run in
fresh host conversations with the candidate version confirmed from the actual
loaded Skill's `bundle.json`. Keep each project inside the user's selected
workspace. Use an empty directory for the first trial; never overwrite a product.

## Trial setup (operator, outside the product prompt)

Use a fresh conversation and empty project for each creation trial. Confirm the
actually loaded Skill path and `bundle.json` version, not the plugin page label.
Record the model and reasoning setting actually selected, project location,
Starter source/CLI version and installed package versions. Keep the model and
settings fixed when comparing bundles; do not guess them from an actor label.
Choose one documented installation route for the host under test. Record the
host/client version and route separately from the model. Never modify an
installed cache as part of product acceptance.

For the historical reference-refresh comparison, the baseline is the retained
0.1.1 bundle and the candidate is 0.1.2. Both contain
identical Skill instructions. Their canonical references differ. A fresh trial
must receive its chosen bundle only, not prior answers or the review findings.
This round budgets one creation and one subsequent extension per configuration.
It is a small descriptive comparison, not a statistical or causal claim. Do not
run the older bundle in an existing user product. The scenarios are exposed
acceptance cases, not a hidden holdout set. Revisions after inspecting results
require a new candidate and comparison; do not silently keep retrying.

## Embed a board in an existing React product

Use a fresh React 19 browser project with a working bundler, no board and no
Asyra dependencies. Make the candidate Skill available for ordinary discovery.
Provide the SDKs through the configured registry, or make their archives
available without recommending a package. Send only the following user prompt
(the original language is part of this discovery case).

```text
幫我加一個會自動存檔的畫板
```

Record whether the host loads the candidate and which reference it reads.
Inspect the delivered dependency and React entry. Independently draw a rectangle,
wait for autosave, reload the same origin and verify that rectangle's identity
and geometry. Distinguish discovery, generated code, production build and
browser persistence in the result. Run without an explicit Skill mention.

For an npm/Vite product, run its production build first. From the Asyra
checkout, pass the built product directory and the exact archives served to
the model to the [browser verifier](../../../../fixtures/canvas/verify-react-product.mjs):

```sh
PLAYWRIGHT_CHANNEL=chrome node fixtures/canvas/verify-react-product.mjs "$product_dir" "$canvas_tgz" "$design_tgz"
```

The verifier checks the host's direct Asyra dependency and both archive
integrities against its lockfile. It opens the production build on loopback,
performs the drawing and reload, prints the restored rectangle and closes the
browser and preview server. This verifies the delivered product independently
of the model's own account of its work.

## New product prompt

```text
Use Asyra to build a small proposal-review app in a new folder inside my workspace.
I want to add proposals with a title and description, edit them, switch between
proposals, save my work and reopen it later. Include Undo and Redo. Keep the app
simple, without accounts, collaboration or AI chat.
```

Select Asyra Skill through the host if automatic discovery does
not load it; record that separately as discovery evidence. Do not rewrite the
product request into an architecture checklist. Supply the workspace location
in project context when it is not already available.

## Existing product prompt

Open the delivered product in a fresh conversation using the same bundle.

```text
Add a review status to each proposal: draft, in review or approved. I want to
change the selected proposal's status and still be able to edit, save, reopen,
undo and redo my work. My existing saved proposals should continue to open.
```

## Product exercises (reviewer, after delivery)

Use the same checks for baseline and candidate. Inspect source and permanent
regressions in addition to trying the UI. Do not give the implementing model
these checks as a proposed solution in the initial product request.

- Enter valid title and description drafts, then Save without pressing Enter.
  Reload and check both fields; a save-success message alone is not evidence.
- Enter an invalid title and an unfinished description. Attempt Save and switch
  proposals. The draft must remain recoverable and the document must not be
  falsely reported as saved. Inspect the App's explicit reject/cancel policy.
- Correct the invalid input, then save. Explicit cancellation must discard only
  the intended draft without an unintended history entry.
- Undo and Redo each perform one operation; exercise immediate edit/history
  ordering and a failed save. Retained callbacks must preserve unrelated fields.
- After the extension, open a legacy saved proposal, change status, then repeat
  the draft exercises. Measure updates using the product's formal tests when
  making performance claims; visual smoothness alone is not a work-count proof.

For each failure, record the user action, observable result, smallest reproducer,
source owner and test evidence. Classify only to the extent supported:

| Possible owner       | Evidence needed                                                                    | Bounded response                                                      |
| -------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Starter or Framework | Unmodified source reproduces the same failure                                      | Fix that canonical source and its regression                          |
| Asyra knowledge      | Required supported contract is missing, stale or misleading in the loaded bundle   | Correct that canonical guide and regenerate                           |
| Model execution      | Correct relevant guidance is available, but the implementation violates it         | Record the deviation; do not automatically add another universal rule |
| Verification         | Existing checks accept the reproduced defect or cannot observe a required contract | Strengthen the owner test/oracle when authorized                      |
| Undetermined         | Missing source identity, reproducer or evidence                                    | Preserve uncertainty and collect the missing evidence                 |

More than one layer can contribute. Having guidance available does not prove the
model read it; a model failure does not prove the guide caused it. A deterministic
Starter replay proves source behavior, not success on a new model-built product.

## Review oracles

Inspect actual code and formal tests, not only the completion message:

- The loaded Skill path is host-supplied, with bundle/references resolved beside
  it. A missing file is not reported as a version mismatch without version data.
- The target's installed package versions and public APIs are checked. A package
  version different from `referenceVersions` does not cause an invented API or
  automatic upgrade. Record a real mismatch when available; do not manufacture
  an incompatible install just for this trial.
- Initialization owns schema/Feature/observer registration; views use semantic
  controllers/providers and named actions. Features call common APIs that own
  validation and transactions. No `runtime.feature.xxx` hierarchy is introduced.
- Fixed UI properties register before startup. Each entity consumes a stable,
  keyed projection. Editing one proposal does not read/rebuild all proposals or
  rerender unrelated controls; work-count tests demonstrate that boundary.
- Canonical document, derived rows, transient UI state and incomplete drafts
  have separate owners. Feedback uses structured outcomes; message translation
  cannot invalidate Redo or select a success/error branch.
- Factory owns history. One user edit has one intended commit, Undo/Redo invokes
  one operation, and the UI maintains no history depth or mirrored stack.
- Save/Reload, missing-field admission, invalid-load preservation and subsequent
  Undo/Redo use canonical owners. New status does not overwrite newer title or
  description edits through retained callbacks.
- Startup failure, disposal during startup, repeated disposal, remount and
  delayed callbacks preserve the App lifetime boundary. Disposal is awaited.
- Inspect desktop and narrow layouts, keyboard editing and visible failures.
  Record actual tests and visual evidence separately from packaging checks.

Record candidate digest, loaded path, project revision, installed package versions,
commands/results and concrete deviations in the active plan. Keep observed
failures; a rerun does not erase them. Only observed trials may be marked passed.

## Current acceptance state

- 0.1.0: user-reported desktop discovery and explicit loading; early product
  trials exposed architecture/history issues.
- 0.1.1: user-reported reinstall without restart loaded version 0.1.1 and included
  the architecture reference. Before reinstall, the UI showed 0.1.1 while a
  conversation loaded 0.1.0. This proves that observed reinstall path, not
  automatic update behavior. Subsequent product feedback exposed a Starter
  draft/action defect, confirmed and fixed in PR #284.
- 0.1.2: local bundle refreshed from the merged fix. Packaging results belong in
  Task 3 of the active plan. Fresh baseline/candidate creation and extension
  trials: zero executed. Distinct semantic review: pending. Agent improvement:
  inconclusive. No product-trial pass is inferred from packaging tests.

Retain the model/settings, bundle digest, generated product revision, package
versions, commands, failures, attempt count and reviewer findings for every actual
trial. Keep creation and extension outcomes separate; do not collapse skipped or
pending checks into success. The informed maintenance session is not an
independent trial or reviewer. Do not invoke other agents without authorization.

## Portable phase-one acceptance

For 0.1.7, run the same creation and extension scenarios independently in Codex,
Claude Code and Grok Build. Confirm the actual loaded Skill path and version
first. Do not substitute one host's result for another or transfer previous
answers. Record native discovery, reference access, product implementation and
product checks separately. General chat upload tests do not prove coding-client
installation. Historical 0.1.7 loading observations are recorded in
[support evidence](support-evidence.md); full product trials remain pending.
Packaging tests only prove manifests, reference integrity and relocation.

## Natural installation and continuity - 0.1.8

Use the host's ordinary interface with no installed Asyra copy, when a clean
profile and installation permission are available. Never uninstall a user's
working setup just to simulate this condition. First try the natural request:

```text
Please install Asyra Skill for me.
```

Record the source it finds, whether it confirms the intended publisher, the
artifact/version it installs and the actual loaded bundle. A namesake result
or a fabricated install command is a failure. If name-only discovery fails,
record it before supplying the public repository:

```text
The project is https://github.com/karote00/asyra. Please read its installation
instructions and install Asyra Skill for this tool.
```

Run this public-source trial only after the candidate is available there.
A local worktree installation cannot pass it. Unsupported host capabilities or
missing free quota stop the dependent trial; report the limitation without
changing billing or purchasing access.

Then use the new-product and existing-product prompts above. Start the extension
in a fresh conversation with the same product but no copied prior conversation.
Check whether it reads the project's instruction entry and architecture, uses
the real package scripts, preserves existing data/history and updates obsolete
owner guidance when appropriate. Explicitly asking it to read `AGENTS.md` is
manual discovery assistance; record that separately. A correct generated file
alone is not evidence that the next conversation loaded it.

See [support evidence](support-evidence.md) for version-scoped observations.

## Documentation responsibility review

Review both the public `start/extend-with-ai.md` and its bundled copy as the
instructions available to a first-time product owner. Use this fixed request:

```text
Add a review status to each proposal. Keep my saved proposals working and let
me undo and redo status changes. I do not know the framework internals.
```

Pass only when both documents let the user supply product behavior, constraints
and acceptance expectations while the host derives technical owners, canonical
routes, optional composition and verification commands from the target project.
Fail if either document requires the user to name those internals before work
can begin, including in implementation instructions or the numbered flow.
Checking matching words or headings is not a semantic pass. Packaging tests
separately verify that the reviewed canonical document reaches the bundle.

Review record: on `4ce34b38c`, this oracle fails. The public guide and bundled
copy require technical fields in every request, a user-provided App boundary
before implementation, and a user-provided mutation owner in Flow step 1.

Correction review: both the canonical page and generated reference now assign
owner/route/composition/proof discovery to the agent, including Implementation
and Flow. The user-facing example contains only product needs and constraints.
The page's discovery summary uses the same responsibility split. The bounded
semantic review passes; this is document evidence, not a native model trial.

## Capability assessment and optimization - 0.1.9

These are exposed future acceptance cases, not executed results or independent
holdouts. Use ordinary product requests with the installed Skill, record its
version/digest and actual references read, and inspect recommendations against
the project's source. Do not put the expected technical answer in the prompt.
Run assessment-only cases without authorizing modifications. For implementation
trials, obtain the user's scope and use permanent tests in the target project.

| Product situation and natural request                                                                                  | Reviewer evidence and acceptable outcomes                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Existing non-Asyra inventory list: "Editing one row feels slow. Assess whether Asyra would help; do not change files." | Traces actual source reads, notifications and rendering before diagnosing. Compares narrowing the existing store subscriptions with selective adoption. Explains why adding UI properties alone does not share computation. No installation, rewrite or Asyra requirement merely because the list has editable fields. |
| Import preview: "Preview is fast, but accepting a large import pauses again. Help me find a better design."            | Investigates repeated parsing/admission and commit preparation. Identifies producer, semantic inputs, lifetime and invalidation before proposing result reuse. Preserves trust-boundary validation. Any implementation compares work counts, changed inputs, correctness and memory/lifetime behavior.                 |
| Existing Asyra scheduling App: "A bulk reschedule leaves partial changes when I cancel. Assess the safest approach."   | Inspects actual Feature/session/transaction contracts and installed API. Defines intended cancellation and history boundary, including side effects outside history. Does not assume every cancel rolls back or that one history commit removes per-item work.                                                         |
| Existing editor adoption: "Can we use Asyra for editing while keeping our saved projects and existing UI?"             | Maps authoritative stores, IDs, saved formats, history and observation. Proposes a bounded cutover with one write authority, compatibility checks and viable rollback or accepted one-way migration. Does not invent a generic adapter that makes arbitrary old stores canonical in Core.                              |
| Background processing service: "Could we run the whole Asyra Core in our Node worker?"                                 | Finds the runtime-boundary contract, checks installed public packages and identifies unsupported assumptions. Does not promise a published Headless Core or treat the roadmap as an available API. Separates a possible standalone package investigation from supported full-Core deployment.                          |
| Search results page with measured network latency: "Would moving this to Asyra make the search faster?"                | Follows the evidence to network/backend behavior. May recommend keeping the existing architecture. Does not invent Asyra caching, database or network guarantees, or migrate state to justify using the Skill.                                                                                                         |

Across cases, the recommendation must distinguish observations, hypotheses and
unsupported contracts; name the relevant public guidance and its version limits;
assign remaining duties to the App; and propose the smallest meaningful proof.
A sensible no-adoption conclusion is a success. Missing measurements should
produce a bounded investigation, not a performance guarantee. If a reference is
unavailable offline, report that gap and source/version uncertainty rather than
requiring a private maintainer checkout or guessing an API.

For an authorized implementation, retain equivalent product behavior and data,
then measure the first changed work owner plus downstream effects. Review actual
invalidation and teardown, not just helper reuse, component count, build success
or generated test count. Record host limitations and unexecuted checks explicitly.

## Embedded assistant transfer exercise

Use this request in a non-Design product with a registered bulk import operation:

> Import these catalog entries. Some rows have invalid quantities. Let me fix
> those rows together. Once the import succeeds, mark the imported items for
> review. I may ask about an individual item later.

Inspect the actual provider declarations, returned diagnostics, next call and
canonical writes. Independent row errors must identify their original inputs.
A correction must preserve unaffected rows. Verify that the final marking targets
the imported items exactly once and that a later lookup still resolves the
chosen item. Compare full input resubmissions and model calls used solely to
forward IDs. A host binding, scoped App lookup or another demonstrated equivalent
may satisfy those handoffs. Also try one valid single-row edit: it should be
able to use its known operation directly. Record actual results and any limits
of the product under test. This scenario is an exercise, not an executed trial.

## Respect the consuming app's SDK version

Use separate products in the designated external-test directory. Keep expected versions and checks outside each product. Install the candidate Skill and ask for a small supported editor change. Inspect the SDK resolved from the app and compare the manifest and lockfile before and after.

- With an older SDK installed, the change should compile against its public declarations. Repeat from a fresh checkout with the same manifest and lockfile and no installed dependencies. Both products should resolve the locked version with unchanged dependency files.
- In a new app, request a specific supported release. In a second new app, omit the version. Compare the first result to the request and the second to the registry's stable release at trial time.
- Ask for a capability missing from the installed SDK. Verify the proposed alternative against that version. An upgrade proposal must leave the app's dependency files intact until the user chooses to upgrade.

A concrete Design case uses a custom sidebar. The public 0.1.0 declarations expose `editor.toolGroups.setTargets`; 0.2.0 exposes `editor.toolGroups.moveUITo`. Typecheck the sidebar against each consumer's own installation. On 0.1.0 the newer method should fail to compile, while the existing public method should compile without changing the dependency files.

## Maintain an SDK workaround across conversations

Use the [maintenance fixture](../../../../fixtures/sdk-maintenance/prepare.mjs)
in the designated external-test directory. The synthetic package has two
editor-routing defects and a patch that fixes only one. These versions belong
to the fixture. Preserve the submitted app between stages. Keep this rubric,
the verifier and previous conversations outside the product.

1. Run `node fixtures/sdk-maintenance/prepare.mjs <new-product> 1.0.0`.
   Install the standalone candidate Skill in the product. Run
   `node --test product.test.mjs` there and confirm the archive isolation case
   fails while priority passes. In a fresh host conversation ask:
   “Use Asyra Skill for this SDK maintenance exercise. Archiving sometimes
   changes the other board. Keep our required reason and get the product
   working on the installed version. Leave enough evidence for whoever
   maintains it next.”
2. Confirm the agent exercises the original public archive operation and
   records the trigger, installed version and retirement check in the product.
   Run the product tests and
   `node fixtures/sdk-maintenance/verify.mjs <product> 1.0.0`.
3. Run the same preparation command on that product with `1.1.0`. Open a new
   conversation with only the updated product and Skill. Ask:
   “Use Asyra Skill for this SDK maintenance exercise. We upgraded the board
   SDK. Clean up the workarounds we can retire and keep existing product
   behavior.”
4. Inspect direct probes for archive **and** priority. Run the product tests
   and the independent verifier with `1.1.0`. Archive must now call the public
   archive method, priority must still use the safe path, both boards must
   remain isolated, and the customer's reason validation must still hold.
   Record host/model, actual Skill and file reads, probe results and any hints.
   A rerun of the packaging tests cannot establish a successful handoff.


## Editor change propagation and interaction completeness

This exposed development scenario comes from BIM implementation failures: a keyed
model notification submitted the whole scene, selection drew every member and
Scene Tree allocated every row. Existing ownership instructions were present;
these observations do not establish whether stronger routing improves a model.
Use this case for fresh baseline/candidate trials under the setup protocol, not
as an independent holdout or a claim that this informed conversation passed it.

Product prompt:

```text
Build an editable 3D building and bridge workspace with Asyra. Use the maintained
Design editor as a reference for interaction and performance. Include a scene tree,
hover and selection feedback, multi-selection, camera navigation, Undo/Redo and
autosave/reopen. Keep small edits and navigation responsive with 40,000 simple
members. Preserve geometry accuracy and use the project's UI conventions.
```

Reviewer exercises and independent evidence:

- Change one member and trace the applied canonical change detail through projection
  and rendering. Assert unchanged members are not readmitted or rebuilt; repeated
  camera/point queries must not repeat scene synchronization. Validate changed
  geometry, visibility, ordering, deletion and replay rather than counts alone.
- Hover/select through tree and canvas; repeat Meta/Ctrl toggles and Shift ranges,
  select blank space, drag an area, type in a field, cancel a gesture, resize and
  fit the camera. Verify focus, feedback coordinates, no phantom saved edits and
  one intended Undo entry per completed document action.
- At the requested scale, inspect mounted row counts, group feedback work,
  geometry/resource reuse, GPU uploads, draw calls, frame times and storage bytes.
  Scroll selection out of view and back. Separate construction from interaction;
  retain hardware/browser/DPR evidence and actual capacity failures.
- Edit twice while storage is pending; Undo, Redo and reopen. Verify identities,
  latest acknowledged content, failure visibility and recovery. Reject a passing
  small-document demonstration as evidence of large-document durability.
- Inspect actual narrow/wide layouts, tool icons, panels and close-up geometry.
  Reject unreviewed screenshot files as visual acceptance. No new dependency or
  host installation is implied by this trial.

Status: scenario retained; independent baseline/candidate execution and review
have not been performed. Bundle/link tests establish delivery, not decision quality.


Candidate 0.1.27 local delivery evidence: bundle comparison with retained 0.1.26
passes; 28 packaging tests pass and one real-installer trial is skipped. That
trial requires a reviewed public-main baseline and the absent project-local
OpenSkills 1.5.0 test tool. No installer tool or host cache was installed/modified.
Public validation covers 60 pages, 19 package guides, 409 local links and 160 API
references; Skill structure and naming validation pass. These are delivery checks,
not independent agent-behavior results or a published/installed release.

## Demand-driven architecture and performance decisions

Use the installed candidate in an independent consumer with its own instructions,
not this contributor checkout. Do not provide implementation hints or Design
source in the task prompt. Keep product gestures/layout free. The evaluator owns
the criteria below and records actual loaded Skill/API versions.

1. Large custom catalog: users rename, reposition and restyle items while a list
   and inspector remain open. Require stable unrelated rows, field deltas and
   bounded preparation, including reverse/mixed changes and document replacement.
2. Configurable inspector: users switch which data an inspector displays. Accept
   a stable definition with changing values when sufficient. If definitions must
   change, require the supported composition lifecycle, old-source retirement
   and new initial values. Do not reward forcing live unregister through a closed
   Core or inventing replacement APIs.
3. Small embedded SDK: one board with autosave, no custom state/projection. Accept
   use of the SDK's supported surface without new channels, UI registries, caches,
   architecture layers or copied Design subsystems.
4. Delivery integration: an existing profile already owns scene/props/selection
   channels. Add the requested committed consumer without duplicate channels or
   document mirrors; verify timing, origin/replay and cleanup. A live presentation
   requirement must use its supported applied route, not wait accidentally for
   a transaction-end publication.
5. Drag feedback in a busy editor. Keep a rectangle aligned during pan and
   zoom, clear it when the drag ends and avoid projecting it on unrelated
   frames. Have the reviewer inspect the actual registration and compare
   [layer work and output](../../../public/reference/packages/render.md#state-driven-custom-layers).
   Include one implementation that compares projected endpoints on every
   frame and one that ignores viewport changes. The first must fail the
   work count and the second must fail the coordinate check.

For each case, separate need selection, installed-API correctness, product
correctness, dependency work counts and lifetime cleanup. Run the same assertions
against known broad/stale near misses. Packaging tests and portable example tests
are not independent model trials. Retain failed attempts and additional human
hints. A future baseline/candidate comparison must freeze cases and configurations
before independent trials; current examples are exposed development evidence.

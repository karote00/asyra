---
name: asyra-skill
description: Embed a drawing board with local autosave in an existing product, embed sticky notes and connected objects, add simulation playback, build or extend an Asyra product, turn a product idea into an Asyra App, assess Asyra adoption or optimization in an existing project, diagnose Asyra SDK bugs, maintain app-owned workarounds across upgrades, or design an embedded AI assistant with App prompts, registered tools and provider handoffs. Use for Asyra development and feasibility requests; exclude unrelated development and operating the in-app AI chat.
---

# Asyra Skill

Help the user turn a product outcome into a working Asyra implementation.
Determine the technical owners yourself from the project; the user should not
need to know Framework internals to describe their idea.

This Skill supplies Asyra-specific knowledge and procedures to the host agent.
The host remains responsible for reasoning, execution and general product quality.

## Trigger Signals

Use for creating an Asyra App, extending an existing Asyra project, integrating
its public packages, reviewing existing SDK workarounds, assessing whether Asyra fits an existing product problem,
or repairing an Asyra-specific behavior.

## Do Not Use When

The task is unrelated to Asyra, or the user only wants to operate an App's
embedded AI conversation. `@asyra/ai-agent-runtime` is an App capability,
not this developer Skill.

## Required Inputs

The desired product outcome and target project. Infer constraints, package
manager, existing owners and tests from that project. Ask only for missing
product choices that materially affect the result; do not ask the user to
supply package names or an architecture design you can establish yourself.

## Preflight

1. Read the target project's instructions and current changes. Establish the
   authorized task boundary and preserve unrelated work.
2. Resolve this Skill from the exact location supplied by the host's Skill
   catalog or explicit user-selected Skill folder. Resolve `bundle.json` and
   `references/` relative to that loaded
   `SKILL.md`; never reconstruct a cache path from a marketplace or version.
   An independent product is not expected to contain these Skill files. If the
   supplied path is missing, report that lookup failure and use the host's
   Skill or plugin inventory to locate the installed Skill; a missing path alone
   is not
   evidence of a version mismatch. A host without filesystem/tool access cannot
   implement or verify a local product; state the limitation rather than claim
   files or checks were completed. Read [bundle identity](bundle.json). Its
   `pluginVersion` is the shared Skill release version, including standalone
   Skill installs. Its `referenceVersions` record which package versions the bundled guides describe. For SDK work,
   [choose the SDK version for the target app](references/sdk/README.md#choose-the-sdk-version).
   Use the version resolved by the consuming workspace, restoring locked dependencies
   with its package manager when needed. For a first installation, honor the requested
   version or source and project constraints before defaulting to the current stable
   release. A Skill update grants no permission to upgrade or downgrade the app.
3. Distinguish an Asyra contributor checkout from an independent consumer.
   In a checkout with `docs/ai/workflows/agent-task.md`, use that workflow and
   current owner documents. In a consumer, use its own instructions and the
   bundled public guides below. Do not require monorepo tools or Flow Inspector
   in someone else's product. Project and user instructions retain precedence.

## Discover existing capabilities before coding

For each requested behavior, search the [task lookup](references/docs/public/start/custom-composition.md#find-an-api-by-task)
with the user's verb and a synonym, including cleanup and failure cases. Search
the local [API index](references/docs/public/generated/api-index.json) for the
relevant owner and receiver. Each task row includes the import and path.
Use the package entries for tasks outside the table. Look for named exports,
`default` instance paths and returned values in `calls`. Observe `typeOnly`.
A path in the inventory is a lead. Internal helpers and deep imports are
outside the public contract.

Verify the consumer's actual version, export path and declared signature,
then check an owner example. Consult `PresetCatalog` for profile eligibility,
dependencies and contributions. Follow the caller through the defaults
actually applied and the callbacks registered on that instance. Check what
the existing tests exercise. An optional method in a return type can be
absent from the object a helper creates.

For a recurring action, compare one relevant change with one unrelated
change. Identify the required effects, work the owner already performs,
work that can be skipped and the first unmet need, if any. Reuse a valid
result or supply the missing binding. If the reference differs or a search
finds nothing, check the installed public declarations before declaring a
gap. Show which required effect the closest supported call cannot provide.
If it promises that effect but fails, reproduce the defect in a regression
test and trace it to the owner. Verify normal use, cancellation and release
with a focused test. Never ask the user to remind you to search.

For example, [check the registered layer](references/docs/public/reference/packages/render.md#state-driven-custom-layers).
`shouldUpdate` can skip `update`. A drag rectangle can project both endpoints
inside `update` before returning `false`. Count work inside both callbacks
and verify that pan, zoom and drag end still update the display.

## Deterministic Procedure

1. Translate the request into an observable product behavior. Identify what
   data must be saved, who can change it and the interactions to support.
   Distinguish assessment from implementation. For feasibility, optimization or
   adoption, start with the [problem-to-capability guide](references/docs/public/start/assess-an-existing-product.md#find-capabilities-from-a-product-problem).
   Trace the actual cause, compare existing-architecture improvements with
   selective Asyra adoption, and state benefits, costs, limits and missing proof.
   An assessment-only request ends with recommendations; it does not authorize
   installation or project changes. For implementation, state a short plan and
   proceed within existing authorization.
   When a reference requests a bounded task contract, derive its technical
   owner, route and proof fields yourself; do not require the user to supply
   them before describing a product in ordinary language.
2. Choose the smallest public entry that meets the product outcome. For an
   embedded board, simulation playback or an existing canvas, start with the
   [SDK overview](references/sdk/README.md). This applies in an existing host
   and in a new product built around an SDK.
   - For sticky notes, arrows and styled domain nodes, use the
     [Whiteboard SDK](references/sdk/whiteboard/README.md). Start with its packaged
     example using the host's installed version or the
     [archive setup](references/docs/public/index.md#embed-the-whiteboard-sdk).
     For editable diagrams, try the built-in inline labels and segment handles
     first. For a custom routing control, use the installed SDK's
     [connection routing contract](references/sdk/whiteboard/README.md#connection-routing).
     Save authored waypoints, leaving automatic bends to the board.
     For custom controls, use the [ticket brief](references/sdk/whiteboard/examples/AI_BRIEF.md),
     typed node definitions, scoped observations and UI slots. Verify editing, Undo, reload and awaited cleanup with the installed
     package. Ordered publication handoffs require host-owned transport and
     durability; do not invent a CRDT or managed collaboration service.
   - For vector drawing, selection and history, use the [Design SDK](references/sdk/design/README.md).
     In React, mount its component in the existing view. For local autosave,
     give the board a stable storage key. Verify by drawing through the UI,
     waiting for the committed edit and reloading the same origin and board.
     Confirm the original shape returns. Keep using this editor for custom
     controls, feature switches and extensions. For a custom sidebar, follow
     [the Position example](references/sdk/design/README.md#show-position-in-a-react-sidebar).
     Move and edit the same control, then undo. For product-specific nodes
     and commands, start with [the ticket editor](references/sdk/design/README.md#build-an-editor-for-your-product).
     Check the created node, its saved fields and history on the owning board.
     Diagnose failures from the compiler, browser
     console, save state and rendered controls before changing integration paths.
   - For time-based playback of a host model, use the
     [Simulation SDK](references/sdk/simulation/README.md). For a host-owned
     canvas and custom tool lifetime, use the [SDK Components guide](references/sdk/sdk-components/README.md).
     Verify the installed package first. Retain existing Canvas 0.1.0 imports
     for published versions. Use the React subpath for a host-owned JSX canvas.
   - When an SDK integration breaks or the user asks which workarounds can
     be removed, follow [Maintain an SDK integration](references/sdk/README.md#maintain-an-sdk-integration).
     Run the original public operation against the installed package separately
     from the app path. Use the owning SDK's release and migration guidance for
     its APIs and documents. Keep product rules and app-owned data with the host.
   - Use the host's package registry or supplied candidate archives. Inspect
     installed versions and declarations. When the SDK covers the request,
     complete and verify that integration in the host's own app. If a required
     behavior exceeds its public extension points, identify that behavior
     before choosing a Framework owner.

   For a product that needs its own Framework App composition, read the bundled
   [public entry](references/docs/public/index.md) for the Generic Starter.
   Read the bundled [composition guide](references/docs/public/start/custom-composition.md)
   before the first implementation slice. Asyra Design is Asyra's best practice:
   it shows why the Framework boundaries exist and how App responsibilities make
   them a complete product. Adapt the relevant paths to the user's needs; do not
   mandate Design's feature set, backend, folder tree or workload for every App.
   [Starter architecture](references/apps/starter-app/docs/ARCHITECTURE.md) explains
   an accessible starting point for the complete, flexible Framework. Starter is
   not the architecture standard or proof that all App concerns are covered. Use the complete Design starter only when its existing product fits;
   use [custom composition](references/docs/public/start/custom-composition.md)
   when the required runtime composition calls for it. Honor an existing
   project or a user-selected starting point. Confirm a documented CLI version
   is available before invoking it; a source snapshot is not registry proof.
   Inspect the generated App's architecture: a published CLI may still contain
   an older template. For a new product, include any required standard alignment
   in the plan and implement it using verified installed APIs. Do not assume
   that installing the newest Skill also updates the CLI or product packages.
3. For Framework or App composition work, read the target's architecture and trace its actual data,
   command, history, persistence and observation owners. An existing Asyra App
   should use Design's best-practice handoffs and the composition guide to locate its maintained
   Feature, common API, schema and projection. A non-Asyra project does not need
   those structures just to be assessed: follow the decision guide's bounded
   adoption and cutover rules, and read composition before implementing a chosen
   Asyra slice. Preserve one write authority per concern; verify public package
   dependencies and environment support before proposing a drop-in replacement.
   Use the [Framework owner map](#choose-the-framework-owner) for package-level
   contracts. Read only the relevant guides:

   | Need                                          | Guide                                                                                                                                   |
   | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
   | Canonical data and ownership                  | [Canonical state](references/docs/public/learn/canonical-state.md)                                                                      |
   | Intent, transaction, cancel and Undo          | [Feature](references/docs/public/build/feature-session.md), [transactions](references/docs/public/learn/transactions-and-durability.md) |
   | Domain values and loading                     | [Schema](references/docs/public/build/custom-schema.md), [migration](references/docs/public/build/persistence-migration.md)             |
   | Views, subscriptions and engines              | [Composition](references/docs/public/start/custom-composition.md), [render](references/docs/public/build/render-boundary.md)            |
   | Collaboration or in-app AI, only if requested | [Collaboration](references/docs/public/build/collaboration.md), [AI actions](references/docs/public/build/ai-actions.md)                |
   | Generated Starter Item extension              | [Starter onboarding](references/apps/starter-app/docs/ONBOARDING.md)                                                                    |
   | Complete Design product extension             | [Design starter](references/docs/public/start/create-design-app.md)                                                                     |

   For session or gesture work, check the [cancellation policy](references/docs/public/build/feature-session.md#choose-the-cancellation-policy)
   before choosing interruption behavior. Inspect the installed exports
   for `SessionCancelPolicies` and its derived policy/outcome types in
   `@asyra/utils`. Default every Feature to `COMMIT_CURRENT`. Discuss the
   specific exception and get explicit approval before using `ROLLBACK` for
   interruption, including a `FEATURE_DEFINED` outcome. The default invokes
   `onEnd` with `detail.cancelled` to settle the latest valid work. With
   `FEATURE_DEFINED`, `onCancel` finalizes the edit and returns the outcome.
   Do not expect a second call to `onEnd` when it chooses to commit. A rejected
   mutation or handler failure still requires atomic rollback and cleanup.
   Reuse the existing session finalizer and Factory history controls; do not add
   an App queue or busy-state mirror. A Skill update does not install newer APIs.

4. Assign each concern to Framework mechanics, optional Preset defaults,
   App domain or backend policy. Reuse the existing owner and supported public
   API. For document-changing intent in an Asyra Core composition, follow the
   Feature, App/Core API and intended transaction route. Presented values come
   from computed data; authored-value controls keep their explicit base semantics.
   Incomplete UI drafts remain local.
   For the Asyra-owned slice, apply the whole-App boundaries below and consult
   the architecture guide for their rationale. Preserve an existing product's owner contracts; do not turn
   a feature request into an unrequested architecture migration.
   For interactive editors, follow [the complete editor change path](references/docs/public/start/custom-composition.md#carry-change-detail-through-the-complete-editor-path)
   before the first slice. Trace changed IDs/fields through projection and engine
   updates, and trace transient camera/hover/selection separately. Inspect the
   matching maintained source and tests when the user requests an App reference;
   a UI overview is insufficient. Define the supported interaction set and a
   representative workload with work-count, visual and durability evidence.
   Do not call a small demonstration a completed editor or a scale proof.
   Follow the guide's [two change routes](references/docs/public/start/custom-composition.md#understand-the-two-change-routes): computed detail drives presented values,
   raw metadata/hierarchy retain their own route, and publications drive durability. Render does not
   dispatch product behavior. Do not copy artificial redraw counters from Starter
   or another App as a substitute for the required state binding. Existing rules
   do not prove the implementation followed them; verify the actual caller path.
5. Implement a bounded behavior with its formal proof. For a bug, first confirm
   an existing test detects it, or add a permanent regression and demonstrate
   failure before changing runtime behavior. Follow the target's commands and
   conventions. Include failure, Undo/Redo and saved-data cases when those
   contracts are affected. Do not turn every small task into a framework audit.
6. Review the diff and run applicable target tests, types, lint and build.
   Report unavailable checks accurately and leave the product ready for review.

## Project Continuity

For a new App created from the Starter, retain the Starter's project-local `AGENTS.md` and architecture
and onboarding guides. Adapt their owner paths and validation commands to the
actual delivered product; remove obsolete example-specific guidance when those
owners are replaced. Keep one authoritative project entry rather than copying
this entire Skill into the product. Do not embed installed Skill/cache paths.

At handoff, record only durable product decisions, real owner locations and
available verification commands in the project's existing instruction/docs
structure. For an existing product, preserve user rules and update missing
Asyra context only within the authorized change. Never overwrite instructions
or add a second competing architecture guide. A Skill update does not migrate
product code or project instructions automatically.

A fresh conversation starts by reading those project instructions and actual
installed packages. If the host does not discover the project entry, ask it to
read that file explicitly; do not promise universal automatic loading. Missing
Skill installation does not justify silently installing extensions. Select
existing project tests for affected Asyra contracts; add a permanent regression
only when needed. Report checks actually executed separately from suggested
checks and host capability limitations.

## Choose the Framework owner

Read the linked package guides for the operation you are implementing. Each guide
identifies its public entrypoints, prerequisites, failure behavior and cleanup.

| When the product needs to… | Follow the handoff |
| --- | --- |
| Install or replace a runtime | [Core](references/docs/public/reference/packages/core.md) coordinates registration, startup and awaited teardown. The optional [Preset](references/docs/public/reference/packages/preset.md) installs selected defaults and a render profile before startup. Check the [runtime boundaries](references/docs/public/learn/runtime-boundaries-roadmap.md) before promising server execution or isolated concurrent runtimes. |
| Turn a gesture into one undoable edit | [Input System](references/docs/public/reference/packages/input-system.md) normalizes host input. [Feature System](references/docs/public/reference/packages/feature-system.md) resolves priority, sessions and cancellation. The product command writes through Core; [Factory](references/docs/public/reference/packages/factory.md) records the transaction and owns replay. |
| Model, move or resize an entity | [Scene Tree](references/docs/public/reference/packages/scene-tree.md) owns IDs, parentage and order. [Props Manager](references/docs/public/reference/packages/props-manager.md) owns property values, schemas and shared relations. For official Groups, use the [hierarchy guide](references/docs/public/build/hierarchy-groups.md) and the Preset geometry adapters. Verify local geometry and displayed bounds separately. |
| Show selection, mode or derived UI | [Selection](references/docs/public/reference/packages/selection.md) owns selected IDs per channel. [System Context](references/docs/public/reference/packages/system-context.md) holds registered runtime properties. [UI Context](references/docs/public/reference/packages/ui-context.md) derives observable values. [Design System](references/docs/public/reference/packages/design-system.md) supplies optional React controls. |
| Communicate a change or calculate geometry | [Reactive Events](references/docs/public/reference/packages/reactive-events.md) carries typed owner signals. [Utils](references/docs/public/reference/packages/utils.md) supplies shared contracts and geometry helpers. Keep the canonical write in its owner. |
| Draw, pick or capture a subtree | [Render](references/docs/public/reference/packages/render.md) owns projection, layers and frame scheduling. [Render Engine](references/docs/public/reference/packages/render-engine.md) defines provider capabilities; [Pixi](references/docs/public/reference/packages/render-engine-pixi.md) implements the 2D backend. Check the capability and use Core's capture/query facade. |
| Load a document or deliver committed changes | [Persistence](references/docs/public/reference/packages/persistence.md) supplies providers and synchronous hooks. Factory publishes completed changes; the App owns storage acknowledgements. Optional [Collaboration](references/docs/public/reference/packages/collaboration.md) transports publications and separate ephemeral awareness. |
| Execute AI actions or change model source | [AI Agent Runtime](references/docs/public/reference/packages/ai-agent-runtime.md) orchestrates registered actions. Its optional Node adapters bind a model source to the same tool executor. The App supplies permissions, transaction policy, result storage and conversation scope. Use the [action guide](references/docs/public/build/ai-actions.md) to test the canonical effect and continuation independently. |

For an embedded assistant, use [Write the App prompt and tools together](references/docs/public/build/ai-actions.md#write-the-app-prompt-and-tools-together).
Take one user request through the prompt, current context, tool contract, App
permission, canonical write and model-visible result. When defining a tool,
identify the next consumer of its output. Bind known dependent steps at the host;
return choices to the model or user when judgment is needed. Check correction
and cross-turn reuse with the same registered executor. For repeated searches,
large replies or draft resubmissions, use the [Design-derived diagnostic guide](references/docs/public/build/ai-actions.md#diagnose-an-expensive-or-interrupted-ai-task)
and compare the delivered receipt with the model's next call before proposing
a change to the prompt or tool.

## How an App connects to Asyra

The following principles are part of this Skill, not prerequisites the user must
rediscover in Design. Design demonstrates them; adapt domain behavior while
preserving these ownership and change boundaries. Start with the product's real
actions, not its folder layout.

### Prefer Framework capabilities; implement only the missing responsibility

Custom implementation is allowed when the installed Framework cannot fulfill
the required outcome. Establish that boundary before writing it. Inspect the
relevant public API, Preset composition and supported extension points; a missing
App binding or an uninstalled default is not a missing Framework capability.
Reuse what exists. When an extension point covers the need, define the domain
behavior there and let Framework execute its registered relationships.

For an actual gap, identify the required behavior, the closest supported entry
and the specific limitation. Keep the smallest custom part at its semantic owner
and reconnect through common APIs, canonical changes and owned cleanup. A custom
geometry algorithm, input adapter or domain rule is not permission to reproduce
selection, transactions, derived UI or scheduling that Framework already owns.
Change Framework itself only within authorized scope. If an installed version
lacks a newer capability, report that fact; do not invent the API or silently
upgrade the consumer.

Before the first slice, record this decision in the existing task plan or brief
handoff: required outcome -> existing owner/public entry -> App definition or
proven missing part -> normal-path regression. For a requested best-practice
comparison, trace the actual registration, input, session, common API, canonical
write, computed consumer and retirement. Match responsibilities and handoffs,
not folder names or rendering dimensions. Different 2D/3D engine math does not
require a second transaction, selection or UI data pipeline.

Then prove that choice through the real public entry. A position-only edit must
reach its dependent output without whole-selection rereads, full-element payloads
or unrelated geometry/material work. A UI Context registration that still calls
an App aggregation controller has not established Framework ownership. Count
work inside delegated helpers and test the affected selection/replay/cleanup
paths. This evidence, not a ban on custom code, determines whether the integration
uses Framework correctly.

### Intent writes data; data changes update views

```text
Input / UI / automation
  -> registered Feature: intent, priority, interaction lifetime
  -> App common API: domain admission and the smallest canonical mutation
  -> Core facade -> Scene Tree / Props / Selection owners
                       |-> Scene property resolution -> local computed values
                           -> computed detail -> presentation projections / Render
                       |-> raw metadata / hierarchy -> their dependent projections
                       |-> document publication -> App durability / transport
Optional animation / presentation module -> local computed values
Undo / Redo -> Factory replay -> the same canonical change consumers
```

The App decides what a wall, label or simulation parameter means. Framework
owners decide how registered values, hierarchy, transactions and observations
behave. A Feature coordinates an action; it is not a second document store.
The common API validates the intended change and uses public Core operations.
It does not directly modify a mesh, tree row or canvas to make the edit visible.
UI intent and Feature runtime access share those common APIs. Define the input,
Feature/session, schema and projection relationships; Framework binds their
registered relationships. Do not recreate those bindings with a UI controller,
another queue or closure-owned gesture state. Use the state supplied to session
handlers. A common API must not become a place to hide duplicate Framework work.
For an Inspector edit, send the selected IDs, field identity and entered value.
The common API interprets that intent and submits the affected canonical fields;
do not construct a full next element in the UI and diff it against a copied
record. If one component of an authored field needs its other components,
resolve that owner once, not again in every wrapper. Keep computed display
values separate from the authored edit baseline. Verify the actual public read
and write path: a mock returning references does not prove that its real API
avoids snapshots or cloning. An API limitation needs owner-level evidence and
authorized repair, not an App cache or a switch to computed data as source.

Use InputSystem for supported mouse and keyboard operations: it already owns
input admission, scope and lifecycle protections. Before adding a native listener,
prove the required operation or metadata is absent from the installed public
contract. Limit the adapter to that gap and enter the same common-API/Framework
path; verify input precision, modifiers, cancellation and ordering. A custom tool,
3D view or different shortcut does not justify a separate input pipeline.
Render consumes projected data and schedules frames; it must not know whether
a change came from dragging, Inspector input, automation, load or Undo.
This is why fixing only the pointer handler cannot repair a broken replay path.

### Keep authored data and computed presentation separate

Canonical Props hold values authored by editor tools. Local computed data holds
the effective values presented now. Scene Tree resolves Props and relations into
computed values; optional animation or presentation modules can change computed
data alone. Their frames must not overwrite the authored base, enter document
Undo or be persisted as tool data. This separation lets the same tool work with
or without those modules, in both 2D and 3D.
Authored tracks/settings may have their own canonical owners; evaluating a frame
does not edit the tool's base.

Render and derivatives of displayed state, including geometry, bounds, picking
and selection feedback, consume computed field/record changes through the
installed projection owner. A small raw Props payload is not a substitute:
Props-only observers miss computed-only frames and App property-to-element
translation duplicates Scene's resolution. Preserve detail without rereading a
full element. Raw hierarchy/metadata and authored-value Inspectors retain their
declared source; evaluated-value UI follows computed data.

On module removal, retire its updates and reproject the current authored base.
Do not write the last frame into Props or restore a stale startup snapshot.
Multiple modules need an explicit composition/lifetime policy when implemented;
do not invent or claim an existing animation scheduler. Check installed Core
exports for the supported local computed update, patch and source reprojection
APIs. A plain editor needs no animation feature to preserve this boundary.

Before accepting an App-owned presentation integration, establish a permanent
computed-only regression through the public API and normal consumers. With Props
unchanged, change a supported computed field and verify displayed output and
dependent interaction, bounded work, unchanged authored/save/history state, then
restoration to the current base after an authored edit. A Props-only subscriber
must fail that same oracle. Cover patches/no-ops used by the product and teardown;
never manually refresh consumers to make the test pass. Reuse maintained SDK
proof for an unchanged embed. See the [integration procedure](references/docs/public/start/custom-composition.md#prove-computed-only-presentation).

### Preserve the meaning and size of a change

Use the Framework; do not rebuild its data pipeline in the App. A Feature submits
the intended fields through the supported Core API. The canonical owner produces
detail changes; transactions, computed projection, Render and UI consume those
changes. The App does not prepare before/after snapshots, copy an element for an
edit, deep-clone event payloads, freeze values for safety, or reread state to diff
what the owner already reported. History retains the owner's before/after
values. Undo reverses recorded edits through the same owners. Rollback
reverses rollbackable writes in the open transaction.

Authored/computed separation is a separation of write authority, not a request
to clone the model. Presentation modules write computed fields through their API,
without mutating authored fields or values already handed to other owners.
Read-only and stable identity describe this ownership contract; neither means
that an App must call `Object.freeze`. Observers consume these values without
mutating them; writes go through the owning API. Explicit file serialization and
an external transport's encoding are separate operations, not steps in each interactive edit.

Verify the actual supported route before changing Framework code. For an affected
operation, prove the changed IDs/keys and value identity through the handoffs;
count reads, `save`/`load`, copies, freezes and downstream work. Equivalent final
output does not prove correct integration. Fix the first incorrect owner, not an
App-only shortcut, second queue or cache around repeated work. If the installed
contract itself causes duplication, identify it and discuss the required scope.

Choose schema fields and their consumers together. For independently editable
values, use registered field updates or the owner's supported collection patch
contract. An atomic object is appropriate when the value truly changes as one
unit. It is not a substitute for a field update when it repeatedly transports,
clones or validates unchanged geometry. Do not assume recursive object diffing.

For example, moving a member writes its position, not a reconstructed member
containing its name, shape and Fill. The applied change identifies the affected
entity and field. Position-dependent bounds and spatial transforms update;
local topology, tree labels and Fill remain valid. A shape edit invalidates that
shape and its dependent bounds. A name edit updates its label and active search
membership, not its mesh. Real dependencies may propagate to ancestors or
connected objects; include those dependents, not every object in the document.

Carry this detail through each handoff. Reducing it to `changed = true` or a list
of IDs alone makes later consumers reread everything to rediscover what changed.
Do not replace that lost contract with checks for the active tool. Mixed changes
and replay must obey the same field dependencies as ordinary edits.

### When the product supports dragging many objects

Before optimizing, [measure a multi-selection drag](references/docs/public/start/custom-composition.md#measure-a-multi-selection-drag).
Use the actual editor with both selection feedback and its normal UI. Establish
a failing work-count or behavior test first. Separate press, held updates,
frame presentation and release. Time comparable builds with profiling off.

- Reuse Input System and Session Manager first. Map supported button phases
  to one session. Give each intent an exclusive Feature with priority and a
  declining start when inapplicable. Set `dragThreshold` in CSS pixels when
  available. Once admitted, dragging back to the press remains a drag. Use
  native glue only for an identified gap. Test zoom, reversal and capture loss.
- On press, use metadata for flags and request named fields for bounds. Check
  the cost inside helpers. Resolve gesture targets once, respecting locks.
- During movement, send every changed field through the session and the
  installed Framework route. If the product previews locally, verify that the
  canvas and presented inspector values change before release while authored
  Props stay unchanged. Check live peer delivery separately. Keep the declared
  cancel policy, transaction admission, ordered reversals and Undo.
  Observe collaboration delivery transitions once and never poll presence per sample.
  Release subscribers on end and failure. A newer release point can go directly
  into the final net write. Reset any axis returning to its evaluated origin.
  Keep derived inputs distinct from selection. A group's content bounds may
  depend on descendants while the UI still receives a single group row.
- Count owner work per sample, element and field. Batch supported fields through
  the registered strategy. Count submissions at both Render and the concrete
  engine. One batch can still split into thousands of commands. For N objects
  moving on both axes verify N native positions and 2N changes. The default
  UI Context aggregate can stop comparing a field once it is mixed. Keep
  every change for other consumers. Preserve the general path for mixed or repeated
  fields. Do not collapse different samples or skip a return to the origin.
- Profile selection overlays independently. One enclosing box needs the
  visible union once per frame. It does not need sorted points, segments,
  networks or a serialized signature for every selected vector. Still test
  exact single outlines, hover, nested transforms and mode changes.
- Exercise pointer and compatibility mouse events together. Count unused
  global broadcasts and hit tests separately. Suspend hover targeting only
  when the product ignores it while dragging. Preserve explicit hit tests,
  drag events and hover recovery. Check installed Preset options first.
- Report changed IDs, render completions, frame timing and any missed frames.
  Verify the same document, selection, gesture, viewport, pixel ratio, device
  and build mode. Do not claim displayed FPS from update throughput alone.

### A projection is a maintained view, not another editable model

Initialize a projection from its declared source at load; presented values use
computed state. Subsequently, consume affected fields/identities from that source and retain
unaffected values and object identities. In a custom composition, explicitly
install the needed projection subscriptions: defining a component or property
alone does not install every Preset behavior.

Scene Tree owns parentage/order; Props owns registered values; Selection owns
selected identities. An App projection may expose read-only rows, flattened
visible IDs or derived bounds. It must not become a competing write authority.
Tree structure changes update the affected hierarchy; a position edit does not
rebuild a flattened tree or rerun name search. Subscribe UI consumers at their
actual dependency boundary. Suppressing React renders after a full-model scan
still pays for that scan; component memoization does not fix the producer.

### Retain computation according to its inputs

A mesh's local topology depends on shape parameters, not camera position,
selection or translation. Prepare it at its owning boundary and reuse its
owner-prepared result while those inputs remain unchanged. Transform,
material, bounds and screen projection have different dependencies and therefore
different invalidation. Update only the affected render records, then let the
registered Render owner schedule the frame. Camera-only work changes the camera
and screen-dependent feedback, not canonical geometry or document persistence.

The same principle applies outside graphics: changing a display label should
not reparse an imported dataset. Reusing a helper is insufficient if that helper
recomputes the result on every call. Define the producer, inputs, lifetime,
invalidation and disposal before adding retained computation. Full traversal
belongs to genuinely whole-document operations such as initial admission; do
not make it the ordinary single-object edit path.

### Transaction, presentation and durability finish at different boundaries

A continuous edit needs live feedback and one intended history action. Use
the Feature's existing preview or live-write path. On interruption, follow
the session policy above and clear transient feedback. Let the same change
consumers reflect the settled state, including after rollback or Undo.
Do not mirror history or manually repaint Undo.

Applied changes are suitable for projections; shared publications are the
ordered document-delivery contract. Immediate/progressive delivery can publish
before the outer gesture settles. Consequently, neither every publication nor
every transaction-status callback means "capture the entire document now."
Use publication identity, origin and the supported settlement contract for the
chosen persistence policy. Verify ordinary edits, immediate edits, rollback,
Undo and Redo separately: replay delivery must not be dropped merely because
it lacks the live Feature's lifecycle. Selection/camera changes do not save.

An incremental store retains the actual ordered changes. A snapshot store has
a deliberate capture/checkpoint policy and acknowledges only the captured
revision; measure serialization separately from rendering. An earlier write
must not mark a later edit as saved. Preserve failed writes and recovery state.
A green Undo screenshot is not proof of durability: reopen the same document
after Undo and after Redo, including deletion/restoration.

### Distinguish transaction admission from redundant work

Before changing a repeated read or validation, identify what each phase proves.
Input-to-owner routing, canonical binding/shared-source admission, batch prepare,
apply-time stale checks and commit validation can inspect overlapping data for
different reasons. Query counts alone do not prove duplication; never impose a
universal "resolve only once" oracle. Keep phase counts and timings as diagnostic
attribution until equivalent responsibilities and a valid reuse lifetime are
established. Shared-property override semantics and transaction serialization
are distinct forms of isolation; preserve both where applicable.

Test rejected batches, stale prepared inputs, journal rejection, cancellation
and Undo through the supported owner. Optimize only work proven unnecessary
without weakening those guarantees. Reuse needs current binding/registration
validity and shared/inherited intent semantics, not just a cached element ID.
Apps must not bypass admission, maintain transaction caches or replace Framework
history. Necessary transaction checks do not justify full-record reconstruction
in presentation consumers. Fewer lookups alone do not choose an API: an exact
target override can do more intent work than an ordinary value update. Compare
the supported routes end to end before replacing one. App transport may delegate
an identical value rule to its registered schema after proving atomic rejection
through the real API; keep distinct product policies such as locks. If a
work-count test conflicts with the documented transaction contract, correct the
test rather than remove the required check.

### Prove the dependency boundary, not only the final picture

For each supported action, test the changed data and the work that must remain
unchanged. Examples: moving one object performs no unrelated row reads or shape
builds; changing Fill does not replace topology; camera movement does not save;
renaming updates only relevant rows/search; removal and Undo invalidate the
right ancestors. Include mixed batches, no-op edits and document replacement.
Count meaningful owner operations along the normal route, alongside correct
output. Test cancellation and replay through that same route. Timing supplements
these assertions; a fast small fixture or a green build does not establish the
architecture's work boundary.

Make these requirements executable in the target project. Before changing a
broken owner, run or add a permanent regression through its normal caller that
fails on the reported behavior or unnecessary work. Preserve that oracle while
fixing the owner, and include it in the existing test/CI entrypoint; an isolated
uninvoked test is not an enforcement mechanism. For a new App, establish the
same dependency assertions with the first complete interaction. Keep the
project's verification command discoverable for later conversations.

Do not treat a citation, a completed checklist, matching folder names or a green
output-only test as evidence of compliance. If an edit moves work to a helper,
count the work inside that helper. If a rule exists but the implementation
violates it, strengthen the executable oracle at that boundary rather than
adding another general admonition. Report any unexecuted required gate; neither
Skill wording nor CI can guarantee that every host will enforce the procedure.

Use the public guides for API details and Design source for examples or an
unresolved contract question. Do not require consumers to reverse-engineer
Design before applying these principles, or copy its backend and product tools
when their App does not need them.

## Select the required architecture proofs

Before implementing an Asyra-owned slice, select only the practices its product
needs. Do not prescribe Design shortcuts, gestures, panels or every subsystem.
Make these decisions yourself from the request and installed composition:

- **Shared delivery:** a Factory channel carries a declared change stream; it is
  not a shared UI store. Reuse installed channels. Choose applied observation vs
  publication by required timing; two consumers alone do not justify a new channel.
- **Derived UI:** use UI Context for needed registered/aggregated display values;
  define computations and field triggers, then subscribe at each consuming control.
  When replacing App controllers, delete their aggregation, selection mirrors,
  recompute queues and full-record reads; do not merely wrap them in UI Context.
  Toolbar modes use registered System Context properties and their UI sources.
  Prove continuous values while the pointer is held, not only after release;
  test cancel and Undo independently.
  Keep canonical data in its owner and incomplete drafts local. Defining a UI
  property is not wiring its recomputation. Inspect actual upstream reads.
  On incremental routes, UI Context owns selected input lifetime and
  declared dependencies. Preset forwards existing detail; it does not gather
  all selected records or even a replacement reference array on every edit.
  Declare all actual dependencies (for example geometry and scale), then prove
  a position change does not rebuild retained records or run unrelated UI
  computations. Separate necessary transaction validation from UI reads.
  Where supported, 2D editors needing held computed values can enable
  `liveComputedUI` with the UI Context default. Check the installed version
  and the actual group bounds dependencies before choosing delivery timing.
  Selection, affected membership/ancestry, load and retirement must renew/release
  that input; unrelated hierarchy changes must not rebuild it.
- **Definition lifetime:** update values normally. Unregister then redefine only
  for an actual definition change, through supported dependency/removal semantics
  while composition allows it. Core composition closes at startup. Retire old
  subscriptions and rebind new subjects; never force a live registry replacement.
- **Narrow consumers:** separate hierarchy, row fields and selection. Pass/read
  only dependencies the control needs and retain unrelated identities. A selector
  that hides a whole-model scan is not sufficient.
- **Computed presentation:** carry computed entity/field patches to presented
  geometry and dependent interaction; do not reconstruct them from Props or
  rebuild a full element. Prove computed-only updates and current-base restoration
  without changing authored/save/history state. Include real dependents.
- **Computation:** establish producer, inputs, reuse lifetime, invalidation and
  release. Count original reads/builds, not just React renders or helper calls.

For selected concerns, read the [decision and executable-example section](references/docs/public/start/custom-composition.md#select-architecture-proofs-from-the-product-need).
Choose evidence with the implementation: correct outputs, permitted dependent
work, unrelated work that must stay absent, invalidation and retirement. Use the
consumer's existing runner and normal commands. Include an intentionally broad
or stale implementation to prove the test detects the failure. The portable
examples test App algorithms; separately verify installed Framework integration.
Do not turn example adapters into claimed SDK exports or a second state system.

A simple SDK embed may need none of these custom owners. State why a concern is
inapplicable instead of manufacturing architecture. If the ordinary installed
API appears insufficient, reproduce the smallest public call and compare the
existing Design route before diagnosing a Framework defect. Missing App wiring,
unsupported requested capability and demonstrated Framework bug are distinct.
Do not modify Framework without explicit scope authorization. Report unmeasured
latency and independent-agent effectiveness separately from passing code tests.

## Whole-App Standard

These are Asyra composition boundaries, not a mandate to rewrite an unrelated
product. Apply only the capabilities selected for the authorized scope.

- Compose Core context, initialization, registered Features, common APIs,
  semantic providers/hooks, views and render layers according to actual needs.
  Add a controller only for a demonstrated responsibility not already handled
  by those owners; a controller is not a required App layer.
  Expose readable named actions; avoid `runtime.feature.xxx`
  call chains and forwarding-only modules. Initialization owns their wiring.
- Register fixed UI properties before Core startup. Read them through Core's
  observation facade and a lifecycle-owned adapter. Dynamic entities use keyed
  projection subscriptions and stable selected values; subscribe in the component that
  consumes the value. Prove canonical reads and notification/render counts, not
  only component splitting. Do not use `React.memo` to conceal broad updates.
- Keep canonical document data in its Core owners, read-only rows in projections,
  selection IDs in registered channels, derived selection and feedback in UI properties, and incomplete input in
  local drafts. Custom domain coordination returns structured outcomes; never
  infer success or history changes from display text, including translations.
- Undo/Redo performs one supported operation per request. Factory owns stacks
  and redo invalidation. Use availability/count queries only if the installed
  public API supports them; do not maintain UI depths, mirror stacks, invent
  `canUndo`/`canRedo`, or introduce multi-step replay controls.
- Admit saved data before canonical load and preserve documented persisted
  identities. Own subscriptions, projections, rendering and async work for one
  App lifetime. Await startup settlement and complete teardown before replacement;
  repeated disposal shares completion, and retired callbacks cannot mutate the
  next session. Follow the architecture guide's lifecycle and extension paths.

## Validation Matrix

- Assessment: distinguish observed causes from hypotheses; identify the public
  capability, App responsibilities, compatibility limits and smallest proof for
  each recommendation. No adoption and unsupported outcomes are valid.
- Optimization: compare equivalent behavior at representative data sizes; count
  source computation and downstream notifications, including invalidation and
  cleanup. Shared helpers or fewer React renders alone do not prove less work.
- Adoption: preserve existing behavior, saved identities and one write authority;
  verify the bounded cutover and rollback or explicitly accepted one-way path.
- Embedded SDK: build the host and exercise a real user interaction through
  the installed package. For an autosaving board, wait for the save and reload
  on the same origin. Record build and browser results separately.
- New App: supported composition starts and one meaningful product interaction
  crosses the intended canonical route; affected persistence/history works.
- New App architecture: identify each owner in the delivered source, inspect
  UI-property subscriptions and update scopes, and verify startup/unmount/remount
  cleanup. An API demonstration or a folder tree alone is insufficient.
- Existing feature: new behavior and its rejected-input path pass, existing
  behavior remains covered, one intended edit retains its history boundary.
- Bug: the same regression fails before and passes after the owner correction.
- Visual claim: inspect the actual rendered result at the relevant scale;
  a build or screenshot file existing is not a visual review.
- Unsupported API/version: report the missing public contract and a bounded
  next step rather than inventing an API or importing private package source.

## Required Output Format

Use the user's language for conversation. Author project files, documentation,
commit messages and GitHub content in English; Traditional Chinese is limited to
required i18n resources/parameters and genuinely necessary test data. Explain
what the product now does, which owner changed,
checks actually run, and remaining limitations. Give local artifact links when
useful. Keep implementation details out of the product's own user interface.

## Guardrails

Keep canonical state, transaction, load and projection owners intact. Use
public `@asyra/*` imports. Do not add a second editable document store or patch
output to conceal an owner bug. Optional capabilities stay optional. Preserve
user data and project instructions. This Skill grants no publishing, remote
push, dependency-upgrade, installation or multi-agent permissions.

The included references are generated from maintained Asyra documents. Links
between bundled guides work offline. External source links provide provenance
or further reading and may describe a different revision; inspect installed
APIs before relying on them. For maintenance, use the installation source to
update the complete Skill or
plugin, then verify its bundle in a fresh session. Do not rewrite the installed
reference snapshot during a task. Tool-specific installation and invocation
syntax belongs to the host; these development instructions are shared.

## Failure Policy

Report the first unresolved owner/API/check failure with concrete evidence.
Continue independent in-scope work, but do not claim completed product behavior
from failed or skipped checks. If the solution needs an unsupported Framework
change, explain that boundary rather than silently expanding the task.

## Citation and reuse

For the software, cite Asa Tsai, Asyra Framework
(<a href="https://github.com/karote00/asyra/blob/main/CITATION.cff" target="_blank" rel="noopener noreferrer">CITATION.cff</a>).
Skill instructions, code and examples use
<a href="https://github.com/karote00/asyra/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">MIT</a>.
Bundled educational text and diagrams use
<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>.

When sharing or adapting a guide, credit Asa Tsai and any other credited
authors, retain notices, link to the original page and license, and indicate
changes. To locate the original, use the path after `references/` in the
<a href="https://github.com/karote00/asyra" target="_blank" rel="noopener noreferrer">Asyra repository</a>.
See the <a href="https://github.com/karote00/asyra/blob/main/docs/LICENSE.md#sharing-a-guide" target="_blank" rel="noopener noreferrer">sample credit</a>.
Applying an idea alone requires no attribution.

# Can an agent discover the right Asyra capability?

**2026-12-18 - Roads experiment (`asyra-roads/`) - Framework and Preset 0.6.1 - installed Asyra Skill 0.1.30**

The guides identify which package should own an edit. Finding the exact
operation, when to call it, and what to release still took source inspection.
The highest-value change would be to document three tasks together with
their failure cases. They are toggling a running feature, grouping a drag
into one undo step and listening only for future contacts.

The app was an unmerged local experiment. App paths are historical evidence
relative to its experiments directory. This report and the maintained checks
stand alone. Reproduce baseline counts on the original revision with Skill
0.1.30. The linked inventory and source guides evolve with the repository.

## What was evaluated

Starting at repository revision `010ae66eb3baeda740057a36c0eb72c427210a1f`,
port a builder with ten switchable blocks and four ways to use the same
marks. Check the [Skill](../../../plugins/asyra-skill/skills/asyra-skill/SKILL.md),
public guides and package exports before introducing an app implementation.
Compare with existing apps, then check behavior using the actual workspace packages.
The installed Skill's bundle manifest identifies Core 0.6.1.

This is one retrospective implementation audit. The symbol sample was
selected after porting. The tests use a local caller and deterministic
capability search. They do not measure model accuracy or the probability
that an agent will find an API unaided.

## Discovery evidence

Each Markdown column counts files with a case-sensitive literal match,
including code examples. The index column reports presence anywhere in the
repository's [generated API index](../../public/generated/api-index.json).
A hit can be a method name or a reference. It does not establish the import
path, support level or correct lifecycle.

| Symbol                    | Public Markdown files | In index | Installed Skill public Markdown files |
| ------------------------- | --------------------: | :------: | ------------------------------------: |
| `applyPreset`             |                     4 |   yes    |                                     3 |
| `LocalStoragePersistence` |                     2 |   yes    |                                     2 |
| `createAiActionRegistry`  |                     2 |   yes    |                                     2 |
| `invokeAiToolOwner`       |                     2 |   yes    |                                     2 |
| `batchActions`            |                     1 |   yes    |                                     1 |
| `registerRuntimeCleanup`  |                     3 |   yes    |                                     3 |
| `setInteractionEnabled`   |                     0 |   yes    |                                     0 |
| `startHistoryGroup`       |                     0 |   yes    |                                     0 |
| `subscribeToEventBatches` |                     0 |   yes    |                                     0 |
| `InputSystemEvents`       |                     0 |   yes    |                                     0 |
| `readCapabilityMetadata`  |                     0 |   yes    |                                     0 |
| `registerShortcuts`       |                     0 |    no    |                                     0 |

Six of twelve names occur in each Markdown corpus. Eleven occur in the
index. The installed public reference folder contains no generated index.
This count excludes internal contributor docs, SDK guides and the Skill's
own instructions. A missing name can still have useful conceptual coverage.

At the baseline the [index generator](../../../scripts/docs/public-api-sources.mjs)
collected immediate member names and merged them per package entry point.
The index contained `shortcuts` but omitted the nested method in
`input.shortcuts.api.registerShortcuts`. The running adapter (`asyra-roads/src/input.js`)
reaches it through the default input instance.

To reproduce from the repository root, set `SKILL` to the installed directory
containing `SKILL.md` and `bundle.json`. Use a matching bundle and revision.

```sh
for name in applyPreset LocalStoragePersistence createAiActionRegistry \
  invokeAiToolOwner batchActions registerRuntimeCleanup setInteractionEnabled \
  startHistoryGroup subscribeToEventBatches InputSystemEvents \
  readCapabilityMetadata registerShortcuts
do
  printf '%s %s %s %s\n' "$name" \
    "$(rg -lF -g '*.md' "$name" docs/public | wc -l)" \
    "$(rg -lF "$name" docs/public/generated/api-index.json | wc -l)" \
    "$(rg -lF -g '*.md' "$name" "$SKILL/references/docs/public" | wc -l)"
done
```

## Decisions that required a second lookup

| Task                                  | Decisive evidence                                                                                                                                                                                                                                                                                            | Consequence in Roads                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start with minimal infrastructure     | [Custom composition](../../public/start/custom-composition.md), [input default](../../../packages/preset/src/defaults/modules/input.ts), [profile binding](../../../packages/preset/src/composition/profile-provider.ts), [starter document](../../../apps/starter-app/src/init/foundation/init-document.ts) | The custom profile installs no renderer. Input installs events and properties. The document (`asyra-roads/src/document.js`) also supplies local scene-tree and property channels. The app draws derived views with Canvas 2D.                                                                                                                               |
| Switch a feature at runtime           | [Core startup](../../../packages/core/src/core.ts), [Design workspace](../../../apps/asyra-design/src/init/workspace-features.ts), [registry](../../../packages/feature-system/src/core/feature-registry.ts)                                                                                                 | Registration closes at startup. Register each definition once, gate interaction, resolve its API again and explicitly release owned observers. Disabling lookup cannot revoke an already captured function.                                                                                                                                                 |
| Keep one undo step for a long gesture | [Feature sessions](../../public/build/feature-session.md), [Core guide](../framework/packages/core.md), [Factory guide](../framework/packages/factory.md)                                                                                                                                                    | The last two guides name history groups. Multiple bounded writes stay visible while a gesture is active. Ending the group makes one undo step. A cancelled pointer keeps completed edits and frees the group.                                                                                                                                               |
| Add a counter after a contact         | [Event bus](../../../packages/reactive-events/src/event-bus.ts), block wiring (`asyra-roads/src/composition.js`)                                                                                                                                                                                             | Direct subscription replayed a buffered contact. The batch observer receives future events only. Filter by channel and unsubscribe on removal. A regression test checks remove, undo and reactivation.                                                                                                                                                      |
| Reuse input handling                  | [Input exports](../../../packages/input-system/src/index.ts), [input implementation](../../../packages/input-system/src/input-system.ts), [shortcut registry](../../../packages/input-system/src/shortcuts.ts)                                                                                               | The default instance exposes `shortcuts.api.registerShortcuts`. Use it for commands and use mapped mouse events for dragging. The adapter (`asyra-roads/src/input.js`) supplies capture, cancellation, pen and touch. The internal `bindToolInput` helper is passed to a build hook and has no package-root export. Avoid a deep import.                    |
| Save and reopen                       | [Persistence providers](../../../packages/persistence/src/providers/index.ts), Relief runtime (`asyra-relief/src/runtime/log.ts`)                                                                                                                                                                            | Save Core data, await teardown and reacquire Core on open. The app owns the library index. Selection of the next paint color, playing notes, hit counts and undo history stay local to a session.                                                                                                                                                           |
| Look up blocks and execute a command  | [Capability search](../../../packages/ai-agent-runtime/src/capability-search.ts), [owner invocation](../../../packages/ai-agent-runtime/src/schema/owner-invocation.ts), [Preset batch actions](../../../packages/preset/src/batch-actions.ts)                                                               | The default summary uses the first sentence. Initial searches for `note` and `instrument` missed useful blocks. Adding the terms to the first sentence fixed both initially. See the ranking regression below. The batch resolves names up front. A later execution failure can leave prior effects in place. Roads replaces the active set in one command. |

A subsequent tooltip edit added “note” to Marbles and moved it ahead of
Sequencer for that query. The search adapter (`asyra-roads/src/machine.js`)
now passes each block's purpose and terms to `readCapabilityMetadata` via
`x-design-discovery`. A regression test (`asyra-roads/test/handoff.test.js`)
gives every block the same tooltip and checks six queries. This tests local
block discovery, separate from finding Framework APIs during development.

## How much composition was actually demonstrated?

The catalog (`asyra-roads/src/blocks/catalog.js`) contains
the behaviors. The four recipes contain initial IDs and labels. The app defines
common contact events, service functions and a selection rule for competing
views. The first version always preferred the board. Reversing feature
declarations failed to expose that behavior because the tests never reversed
the user's assembly order. The revised app records tool order in the Core
document. It can also fix that order across removal and reactivation.
The front tool supplies the view. Numeric forces add up and all attached
overlays can run. The host defines the available contributions and how they
combine. On the board, a beat launches a ball and contact triggers a note.
On the grid, a beat plays a column and a separate drop can strike marks.
These are app policies. The Framework provides the underlying lifecycle,
document and events.

The [extension registry](../../../packages/utils/src/registry/extension-registry.ts)
can apply a set of targets and extensions to a context. Roads needs to
repeatedly activate a single known feature while keeping other counters,
audio and subscriptions alive. It uses the feature registry for admission
and `MapRegistry` for the currently attached contributions and their disposers.

The tests rename every block, reverse their declaration order, assemble a
combination outside the recipes and remove the winning views. A separate
listener written only in a test can join and leave without changes to event
producers. These checks cover specific forms of independence. The experiment
does not load new executable behavior after startup. It uses one shared Core
lifetime at a time. Results do not establish concurrent isolation or compatibility
across versions.

## Five improvements and how to check them

1. **Framework API index.** Preserve the package, public subpath, export, receiver
   and nested operation. Distinguish type-only exports from runtime values and
   keep private methods out of recommendations. Check aliases, constructor
   instances and the return value of a registry getter against source types.
2. **Asyra Skill.** Include a versioned offline projection and search it before
   writing a substitute. Check the consumer's declarations and a real use,
   including the end of the resource lifetime. Reject a private helper even
   when its name matches the request. Verify the standalone export in isolation.
3. **Public guides.** Index tasks using the vocabulary of a user request. Put
   the import, prerequisites, cleanup and a common failure together. Check
   the difference between ending one history group and committing each move,
   and between a buffered event and a new delivery.
4. **Preset.** Describe what each selectable default contributes, its public
   dependencies and supported profiles. Show which parts remain with the app.
   Verify actual input events and properties under the custom profile, implicit
   defaults, fixed installation order and incompatible requests.
5. **Agent evaluation.** Give the caller a task without API names. Check lookup
   with only the exported Skill as well as a checkout. Keep a negative control
   that passes the app's own tests yet bypasses the shared implementation.
   Measure owner reuse and cleanup independently. Only fresh trials and a
   separate reviewer can establish whether agents need fewer reminders.

The [implementation plan](../framework/plans/capability-discovery-plan.md)
separates these checks from deployment and model evaluation.

## Recheck with the proposed changes

The same twelve names now occur in public Markdown, the generated inventory
and the offline task lookup in the 0.1.31 Skill candidate. Each lookup row
pairs a public import and receiver with a lifecycle note. Repeat the search
above with `SKILL=plugins/asyra-skill/skills/asyra-skill` in this checkout.
The [task guide](../../public/start/custom-composition.md#find-an-api-by-task)
and [standalone checks](../../../scripts/__tests__/developer-agent-bundle.test.mjs)
cover everyday queries, including a missing public path. The
[packed consumer](../../../fixtures/framework-release-consumer/src/__tests__/release-flow.test.ts)
also registers and releases the shortcut without repository imports.

These are coverage and behavior checks on the original sample. The
[agent evaluation](../tools/agent-evals/README.md) can reject a second keyboard
listener and a leaked command in replay. A claim about fewer user reminders
still requires fresh independent tasks and reviewer judgments.

## Additional observations outside the five changes

Core declares an `HTMLElement` parameter.
The JavaScript test runs without one under the custom profile. A supported
typed entry point would need its own contract test. Measure the cost of a
minimal preset import before adding a separate entry point. The original
minified single-file build attributes 1,429,675 bytes to Three and 550,580
to PixiJS in esbuild's output metadata even though Roads requests no WebGL
renderer. These numbers measure included code. Frame cost requires a
separate measurement.

## Reproduce behavior

For the original experiment only, run from its directory with dependencies built.

```sh
node --test --test-concurrency=1 test/*.test.js
node build.js
node --input-type=module <<'JS'
import build from './build.js'
const inputs = Object.entries(Object.values(build.metadata.outputs)[0].inputs)
for (const name of ['three', 'pixi.js']) {
  const entries = inputs.filter(([file]) => file.includes('/' + name + '/'))
  console.log(name, entries.reduce((sum, [, data]) => sum + data.bytesInOutput, 0))
}
JS
```

The document tests (`test/document.test.js`)
exercise Core and history. The local action tests (`test/handoff.test.js`)
run without a DOM. The page tests (`test/page.test.js`)
execute bundled code in jsdom with simulated frames and canvas methods.
The audio tests (`test/audio.test.js`) check
sample generation, delay routing, collision pitch and teardown with a stand-in
audio context.
They do not measure visual fidelity, browser performance or audio quality.

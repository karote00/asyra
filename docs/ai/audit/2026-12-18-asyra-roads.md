# Can an agent discover the right Asyra capability?

**2026-12-18 - Roads capability audit - Framework and Preset 0.6.1 - installed Asyra Skill 0.1.30**

The guides identify which package should own an edit. Finding the exact
operation, when to call it, and what to release still took source inspection.
The highest-value change would be to document three tasks together with
their failure cases. They are toggling a running feature, grouping a drag
into one undo step and listening only for future contacts.

## What was evaluated

At repository revision `010ae66eb3baeda740057a36c0eb72c427210a1f`,
the audit compared public guides, package exports and the installed
[Skill](../../../plugins/asyra-skill/skills/asyra-skill/SKILL.md).
The installed bundle identified Core 0.6.1. The sample was selected after
implementation. The counts measure coverage of twelve API names.
They do not measure model accuracy or the probability that an agent will
find an API unaided.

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
`input.shortcuts.api.registerShortcuts`. The default input instance exposes that method.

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

## Questions that required a second lookup

- What does a custom profile install? Compare the
  [composition guide](../../public/start/custom-composition.md) with the
  [Preset input default](../../../packages/preset/src/defaults/modules/input.ts).
- When does registration close? Check [Core startup](../../../packages/core/src/core.ts)
  separately from runtime interaction settings.
- How does one drag become a single undo step? The
  [Feature session guide](../../public/build/feature-session.md) explains
  the lifetime of the edit.
- Does a subscription include earlier events? Check both the initial state
  and the next delivery when verifying a subscriber.
- Which input instance owns a shortcut? Register and release the shortcut
  through that instance. The [command lifetime case](../tools/agent-evals/README.md)
  checks isolation and cleanup.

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

The same twelve names were found in public Markdown, the generated inventory
and the offline task lookup in the 0.1.31 Skill candidate. Each lookup row
pairs a public import and receiver with a lifecycle note. To check the current
revision, repeat the search above with
`SKILL=plugins/asyra-skill/skills/asyra-skill`.
The [task guide](../../public/start/custom-composition.md#find-an-api-by-task)
and [standalone checks](../../../scripts/__tests__/developer-agent-bundle.test.mjs)
cover everyday queries, including a missing public path. The
[packed consumer](../../../fixtures/framework-release-consumer/src/__tests__/release-flow.test.ts)
also registers and releases the shortcut without repository imports.

These are coverage and behavior checks on the original sample. The
[agent evaluation](../tools/agent-evals/README.md) can reject a second keyboard
listener and a leaked command in replay. A claim about fewer user reminders
still requires fresh independent tasks and reviewer judgments.

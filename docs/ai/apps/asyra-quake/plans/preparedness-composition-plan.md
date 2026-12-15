# Quake plan for composable preparedness tools

**Status** — Planned, unscheduled. No implementation, deployment or field
trial is authorized. The Quake maintainers own App delivery and closeout.
The [product brief](../PRODUCT.md#6-how-asyra-brings-the-experience-together)
and [local exercise](household-preparedness.md) continue to govern existing
behavior. The [Framework plan](../../../framework/plans/shared-schema-composition-plan.md)
owns shared data semantics and runtime capabilities.

## Product test

A resident asks for a family card with just one fact, “We plan to meet at
the school gate.” Produce a useful draft without a map, onboarding, account
or installed neighborhood tool. Later the resident asks what to check at
the entrance. Add the visit checklist. It already knows the meeting point.

The resident closes the conversation, changes the entrance and sees both
tools reflect the change. Removing the card leaves the checklist working.
Sharing those tools lets another household start with its own information.
No one has to connect fields, copy answers or keep an AI session alive.

This is the first product test of the parallel human and AI inputs in
<a href="https://github.com/karote00/asyra/pull/443" target="_blank" rel="noopener noreferrer">PR #443</a>.
Use one Core for the workbook. Keep the existing district and household
simulation routes independent. Use fictional local data throughout.

## Data shared by declaration

| Domain schema              | First consumers | Meaning                                                                                                                                   |
| -------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| A - Agreed meeting point   | H and Y         | The household's current place and entrance, with an explicit revision. An incomplete proposal stays a draft until accepted.               |
| B - Household contact plan | H               | Private contact arrangement. Only include it in a card preview when explicitly requested.                                                 |
| C - Visit observations     | Y               | Conditions observed at an entrance, the date and the relevant location revision. A note alone cannot confirm a visit or official opening. |

H is the family card. Y is the entrance checklist. Both resolve the same A
in either order. A permitted preview can show the same proposed change in
both tools. Outside that preview, the last confirmed point stays current.
Keep independent answers private until the household chooses to compare them.

Other neighborhood places, a backup location and a person's first answer
are distinct facts. Do not infer an agreement from equal labels or copy
the agreed place into every map entry. Where a record refers to the agreed
point, keep its identity. A past observation remains tied to the revision
it describes.

The first proof isolates these three inputs. The full card also consumes
agreement, practice and issue status under their own declared meanings.
Changing a private visit note in C must leave H alone. A separate confirmed
visit operation may change a status that the full card explicitly consumes.

### What a host can use

Apply the [SDK contract](../../../framework/plans/shared-schema-composition-plan.md#reusing-a-tool-through-an-sdk)
to the family card and entrance checklist. Each tool can be consumed on its
own. A household preset can select both and supply guided prompts. A host
can also assemble them directly and provide its own controls or no UI.
Test this through the Quake App boundary without building a new SDK package.

- Each tool's Feature consumes its declared data directly.
  The Component itself remains available for the next operation. Text, a
  printable page and AI responses are projections. None owns another copy.
- Fields supply their own empty-state defaults. A compact preset may hide
  an empty contact field. A guided preset may ask for the entrance. The
  App can use local or server-supplied settings. No server is required here.
- Quake owns the conditions for agreement, practice, consent and issuance.
  A missing optional contact does not block a draft. A missing required
  entrance cannot become a confirmed agreement through a different preset.
  Never save placeholder text, infer an official status or turn a generated
  suggestion into evidence.

### Compose a custom family card

Proposed JSX for a host already in the current household session. The names
illustrate the [field composition contract](../../../framework/plans/shared-schema-composition-plan.md#compose-individual-fields).
They do not add personal data to the workbook or define a published API.

For the complete official card, render the root component alone.

```tsx
<FamilyCard />
```

The root supplies the official layout, field order and presentation defaults.
It assembles the same fields exposed on `FamilyCard`. Private contact details
still require explicit inclusion. Rendering the card never issues it.

For a custom layout, select just the fields the panel needs.

```tsx
<CustomPanel>
  <FamilyCard.name />
  <FamilyCard.relations />
  <FamilyCard.position />
</CustomPanel>
```

`CustomPanel` supplies layout only. Each child finds its own permitted data
in the current session. Any one of the three can stand alone without a
parent `FamilyCard`, a full workbook snapshot or host-side conditionals.

Keep `FamilyCard.name` in the consumer test. A plain function already has a
read-only `name` property, so attaching this field with `Object.assign` can
fail before the first render. Type-check both examples against the same
export and render them together. Confirm that the field displays the
permitted record value, never the component's function name.

| Selected field         | Example field default when the value is absent                |
| ---------------------- | ------------------------------------------------------------- |
| `FamilyCard.name`      | Keep the label and leave its value blank.                     |
| `FamilyCard.relations` | Hide the label and value together, leaving no empty row.      |
| `FamilyCard.position`  | Show a localized placeholder such as “Meeting point pending”. |

For this example, `position` displays the agreed meeting point A. A checklist
edit to A reaches that field directly. The placeholder never becomes a place,
a confirmed agreement, an AI input or a saved value. The field choices above
are illustrative defaults that a preset can customize independently.

## Task Q1 - Establish the workbook boundary

**Entry.** Start with the [current runtime](../../../../../apps/asyra-quake/src/prepare/runtime.ts),
[device format](../../../../../apps/asyra-quake/src/prepare/record.ts),
[agreement](../../../../../apps/asyra-quake/src/prepare/agreement.ts) and
[checks](../../../../../apps/asyra-quake/src/prepare/checks.ts). This task
can proceed before Framework changes.

**Work.** Trace a meeting edit from the form into `preparedness.edit`.
Today the reducer returns a Book, the device path may save it, and the UI
Property `preparedness.workbook` publishes the snapshot. Identify authored
facts, transient answers, presentation, computed status, evidence and durable
acknowledgements. Record the expected results of the existing
[exercise flow](preparedness.flow.json) before changing ownership.

Check two concrete limits before committing to a storage design. The current
device decoder requires the complete Book shape. The current access change
clears visit dates. Trace which facts can round-trip and which are only
current status. If preserving dated evidence needs a new storage contract,
bring that decision to the App owner before Q3. Do not add a silent format
upgrade or store evidence in a presentation field.

**Acceptance.** Preserve separate answers, comparison, solo practice, visit
and recall checks, card revision, explicit contact inclusion, print and
offline recovery. Verify opt-in storage, unreadable records, failed writes,
erase and restored tabs. Keep existing agreement and checks tests and the
browser workbook cases as regression oracles. A rejected save cannot appear
as a successful durable write.

## Task Q2 - Deliver a family card on its own

**Entry.** Use Q1 and the existing browser Core. No map, district renderer,
AI service or Core startup change is required for this first case.

**Work.** Replace the card's whole-book dependency with declared domain
Properties and named Feature operations. Separate preview, confirmation,
revision and issue. Keep genuine edits in the owning transaction. Retain
only temporary UI state in UI properties. The old reducer and the new path
must never both own the same fact. Reuse the current device format at the
storage boundary. Persist only accepted changes and keep save acknowledgement
separate from a runtime commit.

**Host exercise.** Use only the card's exposed operations, with no Quake
screen or preset loaded. Query a draft, subscribe to changes, submit an
authorized edit and read the revised preview. Unsubscribe and verify that
the next edit produces no callback for that host. The host never imports
the workbook reducer or reads the device record directly.

**Field exercise.** Mount only the three fields in the custom panel. Verify
the three empty presentations together. Supply and clear a relationship.
The row appears and disappears without remounting the panel. Then render
only the meeting point and verify zero reads and subscriptions for the
omitted fields, including private contact data. Count actual reads, updates
and cleanup. Reorder fields and remove one without affecting its siblings.
Render `<FamilyCard />` beside the custom panel using the same import and
session. Verify that each named field, including `FamilyCard.name`, renders
independently. Choose different empty presentations for the meeting point.
One edit updates both views and one Undo restores their respective empty
presentations. Unmount either view and verify the other stays current.
No layout change edits the document.

**Acceptance.** Test no input, a place alone, an optional contact, unrelated
fields, a conflicting answer and a complete agreement. Deliver a blank or
partial draft as appropriate without issuing a card, persisting a hidden
answer or manufacturing a completed task. Compare the host result with
guided, compact and plain text views of the same data. Switching presentation
writes zero facts and creates zero history entries. A normal edit must not
require a second writable workbook. Retain the last valid stored copy on
failure.

## Task Q3 - Compose the entrance checklist

**Entry.** Use Q2 and the [F1 shared-data proof](../../../framework/plans/shared-schema-composition-plan.md#task-f1---prove-shared-data-through-public-composition).
Establish both startup orders with the public composition facilities.
Exercise runtime additions and removals when F3 is available.

**Work.** Declare A and C for Y. Read A through the same relation as H.
Use the current revision to distinguish prior observations from current
checks. A changed entrance reopens affected checks and marks an older card
for review. Retain the evidence behind the old revision. Do not rewrite it
during Undo or mistake an earlier visit for a new confirmation.

**Acceptance.** Verify the A, B and C cases below with identity assertions,
serialized record counts, actual subscription calls and derived work counts.
Cancel a proposed entrance change and verify the prior point, checks, card
revision and device record remain intact. Repeat and confirm the change.
Only that confirmation may invalidate the checks for the prior entrance.
Exercise editing A through either permitted tool, cancellation, one Undo
and Redo, reload and an unchanged edit. Prevent a stale async response
from changing a new visit. If an accepted record cannot be represented
without loss, stop before overwriting it and surface the storage decision.

## Task Q4 - Let a person or an agent compose the same tools

**Entry.** Use the Q2 and Q3 Features, the existing
[AI Agent Runtime](../../../framework/packages/ai-agent-runtime.md)
and F3's approved membership operations. Begin with deterministic local
action calls. No real model, uploaded content or off-device request is needed.

**Work.** Expose selected Quake operations as registered AI actions.
Use the same commands and queries as the host exercise. Check discovery
and execution against the current document and grants. Use Recipes
only for ordered operations that need them. An agent may propose a draft
from supplied text. Require resident confirmation before recording extracted
facts. A person can perform the same operations with AI disabled.

For example, a request to prepare for a visit can use Y alone. A request
to print a family card can use H alone. A request to check the entrance and
revise the card can use both in either order. The agent selects the actions
that help with the request. Quake never requires a fixed sequence of pages
or an agent-generated mapping for A.

**Acceptance.** Execute H alone, Y alone, H then Y and Y then H. Remove and
re-add either tool at the pinned revision. Refuse update, redefine and a
replacement disguised as removal followed by addition. Stop the agent and
continue through the workbook. Save and reopen a tool definition for another
household. Inspect the payload and prove that the recipient sees only its
own data and permitted actions. Keep sharing a printable card a separate,
explicit resident decision.

## Task Q5 - Verify operation without a user interface

**Entry.** After Q4 and the [F2 non-visible lifecycle](../../../framework/plans/shared-schema-composition-plan.md#task-f2---run-one-core-without-a-canvas),
run the same scenarios in a clean Node consumer. Supply these results to F4
for joint verification. F4 completion is independent of later Quake expansion.

**Acceptance.** With no React tree, DOM, Canvas, browser storage, renderer
or AI connection, prepare the same card draft, confirm an allowed edit,
read the checklist, reject an invalid change and undo the edit. Compare the
accepted data, revisions, history, failure results and omitted private fields
with browser execution. No visual dependency may be required to decide a
domain outcome. Printing remains an optional adapter.

## Task Q6 - Extend only where shared data has a demonstrable use

**Entry.** Pass the first two tools and joint F4 verification. Review each
next group against the product brief and existing exercise before moving it.
Keep accepted behavior available during each change.

| Next group                                   | Shared facts and proof                                                                                                                                           |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Household needs and surroundings             | A changed access need reopens relevant entrance checks and assistance review. Unrelated observations and training survive.                                       |
| Equipment, practice and preparedness history | One recorded exercise appears in the relevant timeline and checklist. Reading a lesson cannot grant a credential.                                                |
| Building records and reviewed assessments    | A cited finding retains its source and revision in an authorized brief. Only compatible reviewed samples enable the teaching view. Household notes stay private. |
| Community exercises                          | Keep consent and participation distinct from household data. Withdrawal retracts affected counts without exporting individual records.                           |

Move each selected group to the same Feature, transaction and schema model.
Reuse presentation and computation only when their actual dependencies
match. Retire the whole-book UI state as its last authored fact moves.
Preserve the validated local storage boundary and current public routes.
Do not add a parallel store, another Core per panel or a general Quake
workflow engine.

## Acceptance cases

| Scenario                                               | Observable result                                                                                                                                              |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Only a proposed place is supplied                      | H and Y show it in the same authorized preview. Neither confirms A or invents B or C.                                                                          |
| One accepted edit to A                                 | One authoritative value, one local history entry and one refresh of each dependent projection. A saved document preserves the relationship on reload.          |
| Edit B, then a private note in C                       | Only an authorized H view showing B refreshes for B. C refreshes Y only. No private field crosses into the other output.                                       |
| Change the entrance after a visit                      | Keep the prior observation and issued revision. Require review for the new entrance. Undo restores the prior agreement without undoing an external issue.      |
| Remove H while Y is working                            | Y keeps A, C and ongoing work. B remains private. A late H result is ignored. Re-adding H reads the latest A.                                                  |
| Select a display option, disconnect AI or deny a write | No invented data, silent grant, document fork or unintended commit. Remaining operations continue.                                                             |
| Share the tool with a second household                 | Public tool configuration and pinned definitions only. No household values, identifiers, private arguments or grants. The new H and Y still share their own A. |
| Attempt to update or redefine a running composition    | Refuse before changing any data, subscriptions, history or active tools.                                                                                       |

Use the [focused unit tests](../../../../../apps/asyra-quake/src/prepare/__tests__/)
and [browser exercises](../../../../../apps/asyra-quake/e2e/) on the same
source as the new action and non-visual cases. Check keyboard, phone layout,
scroll position, equipment selection, save feedback, print and offline use.
Retain the existing rendering budgets and verify smooth 60 fps playback on
the selected reference device separately from headless execution. Camera
and playback frames must not rebuild the workbook. Compare actual reads and
work counts in addition to visible results.

Stop on disclosure, lost evidence, a false confirmation, divergent results
or broken existing routes. Report field validation, engineering acceptance
and production readiness separately. Runtime migration is deferred to
[future Framework research](../../../framework/plans/shared-schema-composition-plan.md#future-research---runtime-migration)
after both plans. No live upgrades, data conversion service, server deployment,
alerts, navigation or new assessment claims are in scope.

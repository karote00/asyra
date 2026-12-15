# Composer research plan

Unscheduled research only. This document defines no public API, repository
service, package, release gate or migration. Continue validating infrastructure
in Apps. Extract a mechanism when different products demonstrate the same
architectural need. Keep domain policy in the App.

## From a catalog to a running instance

```mermaid
flowchart TD
  human[Human] --> compose[Compose]
  agent[AI agent] --> compose
  catalog[(Approved definitions)] --> compose
  compose --> definition[Versioned composition]
  definition -->|Review and publish| catalog
  definition --> bind[Resolve dependencies and check grants]
  bind --> instance[Runtime instance]
  instance --> view[Optional interaction adapters]
  human --> operate[Invoke permitted actions]
  agent --> operate
  operate --> instance
```

Publishing a definition and starting an instance are independent choices.
The two paths share a contract, never a user's live state.

## Can a saved composition become a component?

Consider a property editor made from selection, validation and an editable
field. Save its wiring as a versioned definition. Use that definition twice
in a larger workspace, once for each document. Each editor should expose the
same operations, outcomes and interaction rules it offered on its own.
The outer workspace should not need to reach into its child controllers.

A useful experiment would retrieve approved definitions from a catalog, bind
them before startup, validate the result, then save the new definition for
another author to reuse. Start with a local catalog. Remote distribution,
live installation and a universal description language remain open questions.

| Representation         | What belongs there                                                               |
| ---------------------- | -------------------------------------------------------------------------------- |
| Component definition   | Stable identity, revision, inputs, outputs, effects and interaction rules        |
| Composition definition | Child references, bindings, exposed behavior and required sharing policies       |
| Instance               | Document references, granted access, drafts, progress, subscriptions and cleanup |
| Derived output         | Rebuildable projections, dependency graphs and optional compiled artifacts       |

Keep definitions free of credentials, live handles and private instance data.
Resolve nested references to exact revisions and content identities. Reject
missing, conflicting or cyclic dependencies before activation. A saved parent
must not silently adopt a changed child. Check affected parents on upgrade,
validate saved documents and replay compatibility, and retain the previous
resolution until migration succeeds. An unavailable or revoked dependency
should produce an explicit diagnostic.

## Who may change what?

Humans and AI agents can each act in any of three roles. Establish authority
for the requested operation independently of who proposed it.

- Authors change a component implementation or contract through review.
- Composers bind approved definitions and may save a new composition.
  Publishing it to other users requires separate authority.
- Operators invoke permitted actions on an instance through ordinary Feature
  and transaction paths. Using a component grants no right to edit its source.

For a remote catalog, verify provenance and compatibility before loading code.
Review the effects of nested components against the host's grants. A child
cannot acquire additional rights from a saved binding. Recheck permission
at execution, including after restoring an instance.

## What must survive composition?

Use the existing [multi-Core tests](../../../../packages/preset/src/__tests__/multi-core.test.ts)
and [injected dependencies](../../../../packages/core/src/__tests__/injected-dependencies.test.ts)
as evidence for specific isolation cases. Identify the owner of each mutable
resource before sharing it. Two editors may use independent Factories. If
they intentionally share history, specify who owns the Factory and who can
retire it. Removing one editor must preserve its sibling's subscriptions,
pending work and history. Ignore late results from the retired instance.

For an edit within one history, verify one intended commit and one Undo.
Across independent owners, state what happens if the second write fails.
Reject unsupported atomic operations before the first write. Where partial
completion is allowed, report completed effects and recovery options. An
ordered batch alone cannot provide cross-owner rollback.

Preserve draft validation, focus, selection, keyboard scope, cancellation
and feedback when an editor is nested. Test an invalid draft followed by
navigation, then a successful edit and Undo. A machine caller should receive
the same domain rejection or committed change without needing a mounted
control. Keep visual layout and pointer capture in the presentation adapter.

## Lightweight review during App development

Use relevant questions in ordinary reviews. Record concrete friction in the
owning App or Framework tests when it occurs. No new approval step is needed.

1. Which decisions depend on the App's domain?
2. Can the host provide dependencies without hidden default lookups?
3. Can two instances use identical keys without interference?
4. Who creates, cancels and releases each resource?
5. Can a larger intent reuse this operation with correct failure and history?
6. Can the definition be saved independently of live instance state?
7. Which interaction rules survive reuse in a different host?
8. What ordering or binding knowledge exists only in the author's head?

Before proposing a shared abstraction, compare actual App cases with
[AI recipes](../../../../packages/ai-agent-runtime/src/recipe-types.ts)
and [Preset batch actions](../../../../packages/preset/src/batch-actions.ts).
Identify which responsibilities genuinely overlap. Demonstrate reuse by
nesting a saved composition, reopening it with pinned dependencies and
replacing one child without changing unrelated components. Use the
[execution roadmap](headless-core-and-core-kernel-future-plan.md#independent-research-paths)
for target-specific experiments. Neither compilation nor Headless Core is
a prerequisite for this study.

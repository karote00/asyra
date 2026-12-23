<!-- Generated from docs/public/learn/intent-and-features.md; edit the source and regenerate. External links may describe a newer revision. -->

# Intent enters through Features

Input describes what happened; a Feature decides whether and how the product
responds. This keeps keyboard, pointer, UI, collaboration, and AI adapters from
becoming hidden business-logic owners.

A Feature registration declares explicit priority, exclusivity, conditions,
and lifecycle. A session can then map one intended interaction through
`start`, zero or more `update` operations, and one `end` or cancellation path.

## Ownership route

Choose one-shot execution for a discrete command and a session for a
continuous gesture. For asynchronous preparation, use a non-transactional
[Feature task](../reference/packages/feature-system.md). A task can return a
proposal. Only a later accepted edit may change canonical state.

A drag that edits the model follows this route.

```text
human or agent intent
→ environment/app adapter
→ Feature condition and priority
→ Feature session
→ app common API
→ one Factory transaction
→ canonical owner
```

Input System normalizes input and manages its explicit browser attachment. It
does not decide which tool wins, what a drag means, whether a command is
allowed, or which canonical element changes. Those are Feature and app-domain
decisions.

## Maintained implementation path

Follow [Build a transaction-safe Feature](../build/feature-session.md) for the
copyable session registration, call site, owner flow, expected result, and
failure behavior. The guide keeps public Feature and Factory boundaries
separate from app-domain mutation meaning.

Use the Feature package registration APIs documented by its public entrypoint.
Do not invent an app-local session manager when Feature System already owns the
lifecycle, and do not put canonical mutations in event listeners or React
effects.

## Failure and disabled behavior

A condition that does not match should leave the Feature inactive. An
exclusive higher-priority Feature may prevent a lower-priority one from
starting. A user interruption normally finalizes the current sample. Follow
the [session policy](../build/feature-session.md#choose-the-cancellation-policy)
to decide whether the session commits or discards it. Handler failure forces
rollback and cleanup regardless of the interruption policy. Never leave an
open transaction or a partial canonical mutation.

When Feature System or an app Feature is not composed, an adapter must not
silently perform the action through a fallback route.

## Validate a Feature

- Declare priority, exclusivity and conditions explicitly.
- Keep start, update, end and cancellation ordered and bounded.
- Verify at most one intended undo commit per session.
- Check that tasks reject overlap, release ownership on settlement and
  leave canonical state unchanged, including after cancellation.
- Check that errors release session resources and restore canonical state.
- Keep mutations out of input, UI, collaboration and AI adapters.
- Use only public Core and app common APIs from the Feature.

## Canonical sources

- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/WORKFLOW.md" target="_blank" rel="noopener noreferrer">Framework workflow</a>
- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/feature-system.md" target="_blank" rel="noopener noreferrer">Feature System contract</a>
- [Transaction-safe Feature guide](../build/feature-session.md)

## Next

- [Learn transactions and durability](transactions-and-durability.md)
- [Build a transaction-safe Feature](../build/feature-session.md)

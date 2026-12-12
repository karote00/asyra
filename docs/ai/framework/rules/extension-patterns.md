# Rule: Extension Patterns

## Use Registration Over Branching

- components
- properties
- schemas
- features
- render layers

Prefer:

- register new behavior in one place
- compose behavior with existing runtime contracts

Avoid:

- adding type-specific if/else chains across multiple packages
- coupling app feature behavior directly into framework internals

## Builtin vs App Logic

- Builtins provide defaults.
- App-level defines domain behavior.
- Keep builtins portable/movable for future package extraction.
- Preset defaults must stay optional and removable by product owners.
- App startup composition expresses non-equivalent changes explicitly: remove
  an old relation, define a new relation/registration, or unregister an entire
  capability before defining the app-owned implementation.
- Relation and unregister operations use stable registration keys, names, and
  owner metadata instead of importing implementation-local preset details.
- The package-author `ExtensionRegistry` contract is additive only: `before`,
  then default, then `after`, then `append`. Multiple entries within one bucket
  preserve the caller's declared order.
- Every extension installer returns its owned cleanup function. Apply rollback,
  target unregister, and full application disposal run cleanup in reverse order;
  cleanup failure remains a structured failure and blocks redefinition. A target
  with a failed cleanup stays applied and retryable; cleanup handles that already
  completed successfully are not invoked again.
- App-facing and shared registry APIs do not expose a semantic-equivalence
  operation. Non-equivalent customization is a visible sequence of relation
  removal or capability unregister followed by ordinary definition/registration.
- `RegistrationGraph` stores only stable node/relation metadata plus
  package-local handlers. Package registries remain definition source-of-truth;
  the graph must not inspect arbitrary code or infer undeclared dependencies.
- `detach` removes the relation and preserves its source registration;
  `unregister-source` recursively unregisters and cleans the source owner.

## Evaluating App Features for Preset

Before moving App behavior into Preset, review the complete Feature with the
developers who will use it. Duplicate code alone is insufficient. Identify what
Core and existing utilities already provide and which decisions belong to each
App. Compare real use cases across the affected Apps.

1. **Default use.** Show the smallest working example and the App code and
   setup it removes. Developers should get a usable Feature without rebuilding
   its lifecycle.
2. **Customization.** Show how to change one condition and how to replace the
   whole policy through public APIs. Document limitations and the setup each
   option requires.
3. **Consistent behavior.** Trace a policy change from input through preview,
   commit, cancellation and history where applicable. Keep related decisions
   together. For example, a selection modifier can affect eligible hits, the
   preview and the final selection. A shared set operation alone leaves those
   decisions with the App.
4. **Composition and opt-out.** Show how the default works alongside another
   Feature and how an App can omit or unregister it and use Framework directly.
   Verify cleanup and independent behavior in both configurations.

Keep the behavior in the App if the default saves little work, splits related
conditions across owners or requires knowledge of internal execution order.
Discuss unresolved tradeoffs with the developers before extraction. For an
accepted proposal, test the default and customized paths in the affected Apps.

## Feature and Capability Isolation

- New app behavior should enter through feature, component, property, schema, render layer, or event registration.
- Features should prove their own behavior through app/common APIs or core facade APIs.
- A feature must not require direct knowledge of unrelated package internals to remain correct.

## Naming Rules

- Use ownership-accurate names.
- Avoid UI-prefixed naming in data/domain packages.
- Deprecated modules should include status in package doc title/body.

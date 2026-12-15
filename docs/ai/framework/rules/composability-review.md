# Composability review

Use these questions during ordinary Framework design and review. Select only
those relevant to the changed behavior. No separate report, approval or CI
gate is required. Address concrete risks within the current scope. A possible
future Composer use case alone does not justify a new abstraction.

1. **Domain boundaries.** Which decisions depend on the App's domain? Can
   the App retain those decisions while the Framework supplies the mechanism?
2. **Dependencies.** Can the host supply dependencies without an internal
   lookup silently switching back to a default instance?
3. **Instance isolation.** When two instances use the same keys, can either
   change the other's state, subscriptions or history unintentionally?
4. **Lifecycle.** Who creates, cancels and releases each resource? Can a late
   result affect a replacement instance?
5. **Combined operations.** When a larger intent reuses this operation, who
   owns commit, failure, cancellation and Undo? Which effects survive rollback?
6. **Definitions and instances.** Can a reusable definition be saved without
   capturing live state, credentials, handles or subscriptions?
7. **Interaction.** Which editing, feedback and cancellation rules should
   survive reuse in another host? Which choices belong to that host?
8. **Assembly.** Which ordering, binding or setup assumptions must a caller
   guess? Can the existing API, initialization code or tests make them clear?

For example, when changing shortcut registration, check which input owner
receives the shortcut and whether disposing one editor detaches another's
listener. That change alone does not call for a serialization format.

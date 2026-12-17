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
9. **Composition independence.** Can compatible components work together
   through shared contracts without rewriting existing components or adding
   guards for specific peers? Keep genuine domain dependencies explicit.
   Would the same rules work for a component introduced later?

For example, when changing shortcut registration, check which input owner
receives the shortcut and whether disposing one editor detaches another's
listener. That change alone does not call for a serialization format.

## Select and Move on the same canvas

In [Asyra Design](../../apps/asyra-design/features/selection.md), press
`V` with the default shortcuts to activate Select. Click a selectable shape,
Shift-click another to add it, then Shift-click it again to remove it.
Drag on empty canvas outside the current selection bounds to start area
selection. The caller does not need to know which objects are on the canvas.
Hit testing and selection rules determine the selected IDs. The default
selection box updates to enclose the selected shapes.

Now add Move. An unmodified drag inside the selection bounds moves the
selection. Move claims that gesture through a higher-priority exclusive
session. When Move declines, Select can still handle the input. Select
needs no check for whether Move is installed.

The host can [override a shortcut](../../../../sdk/design/README.md#manage-shortcuts-in-one-editor)
or [disable movement](../../../../sdk/design/README.md#disable-editing-features-or-hide-the-built-in-ui)
without editing Select. Apply the same test to new customization requests.
If a developer supplies a different selection box or exposes a display
setting to users, can they keep the other defaults? A custom box should
read the same selection without taking over hit testing or input handling.

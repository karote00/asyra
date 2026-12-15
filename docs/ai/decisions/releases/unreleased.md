## 2026-12-14 - Optional ordered batch actions

Preset provides a standalone named batch helper and a runner for bound steps.
Design injects the runner into AI Runtime after approval so normal automation
can share dispatch without loading AI. Runtime retains provider validation,
permission, cancellation and receipt handling. Apps control history grouping.
See the [Preset contract](../../framework/packages/preset.md#optional-ordered-batches).

## 2026-12-14 - Scope local attachment data to element instances

Design uses a [Core lifetime token](../../framework/packages/core.md#bounded-document-observations)
to associate a partition's original attachment basis with its live root.
A new object with the same document ID cannot inherit that basis. Core keeps the
scene object private and the token stays outside the model's action catalog.

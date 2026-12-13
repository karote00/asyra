## 2026-12-14 - Optional ordered batch actions

Preset provides a standalone named batch helper and a runner for bound steps.
Design injects the runner into AI Runtime after approval so normal automation
can share dispatch without loading AI. Runtime retains provider validation,
permission, cancellation and receipt handling. Apps control history grouping.
See the [Preset contract](../../framework/packages/preset.md#optional-ordered-batches).

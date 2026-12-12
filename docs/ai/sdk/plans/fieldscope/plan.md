# FieldScope scene delivery

## Share the authored greenhouse

Give the existing FieldScope app and a separately installed consumer the same
greenhouse, plant and fruit identities, surfaces and view controls. Preserve
every current app route. Exclude releases, deploys, changes to existing product
decisions, and changes to unrelated SDKs or framework contracts.

### Design review

FarmConfiguration owns dimensions and validation. The deterministic crop
generator consumes strip layout and insets. SiteGeometry owns model, primitive
and projection reuse, immutable PreparedScene and replacement identity.
The existing Preset spatial adapter owns rendering and disposal. No framework
change is needed. Move these owners together under a typed Scene SDK.
Use public package entries for application imports and keep test oracles with
their current app consumers. Leave all operator-specific controllers and assets
with the app. Existing synthetic boundary data is required by those consumers.

| Step | Owner and input | Result and failure check |
| --- | --- | --- |
| Scene | SDK reads a versioned configuration in metres using the established generator. | Reconstruct an identical ordered planting and original mesh source. Reject invalid versions, changed data, and stale revisions. Check reuse across camera changes and invalidation on edits. |
| Consumer | App imports package exports and mounts its current view and workflow. | Verify app typecheck, package content, focused greenhouse and camera tests, linked operator regressions and external installation. Reject missing modules or accidental app imports. |

[Flow contract](scene.flow.json). Run scoped unit tests and browser checks.
Inspect the packed package in a separate consumer before accepting the handoff.
Only source integration is in scope. No package publication or version release.

---
'@asyra/preset': patch
'@asyra/render': minor
'@asyra/core': minor
---

Consume spatial object, camera and hierarchy changes once in the Three adapter.
Retain synchronized scene objects across unchanged queries and frames, preserving
screen order, visibility and transform correctness without repeated full-scene
reparenting.

Consume painted screen paths like the 2D adapter, preserving immediate fill/stroke
pairs without redrawing earlier overlay edges for each subsequent stroke.

Bind registered layer state notifications to Render-owned demand scheduling and
retire sources on removal and teardown. SpatialLayer supports the binding without
an App redraw counter. Share immutable admitted mesh geometry within the live
engine lifetime, releasing the allocation after its last object is removed.

Expose instance-scoped applied Scene Tree detail through Core for immediate read
projections, independently of committed document publication delivery.

Own root matrix synchronization across driver and transmission handoffs. Retain
opaque mesh batches in bounded partitions without changing logical picking or
bounds identities; camera frames reuse instance buffers and member edits update
affected partitions. Preserve independent resource ownership and excluded effects.

Use logarithmic depth in the shared Three provider to preserve occlusion between
separated surfaces across large perspective scale ranges without moving model
geometry or increasing the near clipping distance.

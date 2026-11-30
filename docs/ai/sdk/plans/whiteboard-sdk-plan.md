# Whiteboard SDK Extraction Plan

Status: planned, not implemented. Updated: 2026-12-01.
The App passed delegated UI/UX/DX acceptance. Asa authorized its integration
and a separate Whiteboard SDK v0.1.0 worktree/PR on 2026-12-01.

The App owns canonical whiteboard behavior. This SDK owns embedding, typed host
extensions, UI composition, provider adapters, isolated instances, packaging,
clean-consumer verification and commercial distribution. It must consume the
App public workspace boundary without forking its domain behavior.

Prerequisite: [Whiteboard App completion](../../apps/asyra-whiteboard/plans/whiteboard-app-plan.md),
including collaboration, owner-tested performance and delegated App review,
followed by its qualified main integration.

## Direction and commercial hypothesis

Build `apps/asyra-whiteboard` as the first real product. It owns whiteboard
semantics and exercises storage, transactions, rendering and extension seams.
Then build `sdk/whiteboard` from the App's public embeddable workspace. The App
becomes a reference consumer of the same exported composition. Keep one source
of whiteboard behavior; extraction must not fork App and SDK implementations.

The commercial value proposition is a customizable embedded whiteboard with
host-owned data and deployable collaboration. Design remains the vector editor;
Canvas remains the lower-level binding. Differentiate through proven integration
quality, domain extensions and measured behavior, not an unverified speed claim.

Proposed packaging, subject to customer and owner review:

- Evaluation/development access with complete examples and local persistence.
- Commercial production SDK license with custom nodes, branding/UI control and
  self-hosted integration; price metric (organization, product or deployment)
  remains open. Do not assume per-seat or per-end-user charges.
- Enterprise support, maintenance commitments and deployment assistance only
  after support capacity is established. Managed hosting is a later product.

Interview 3-5 potential design partners before freezing public API and pricing.
Validate their first use case, required node types, storage/security constraints,
integration time, alternatives, willingness to pay and procurement expectations.
Measure time to first editable board, first saved custom node, successful
production pilot and support effort per integration. These are proposed research
activities, not outreach authorized by this task.

Current `sdk/design/package.json` declares MIT. This plan changes no license and
must not imply that an existing permissive distribution becomes restricted.
The new SDK's commercial differentiation and distribution boundary need explicit
owner review, including source availability, evaluation rights, notices,
transitive licenses, redistribution, offline behavior and update/support policy.
Do not implement a license server or gate access to existing user documents
before those terms are decided. Preserve read/export recovery under any proposed
entitlement failure policy.

Official comparison sources, checked 2026-11-30:
<a href="https://tldraw.dev/faq" target="_blank" rel="noopener noreferrer">tldraw FAQ</a>
and <a href="https://github.com/tldraw/tldraw" target="_blank" rel="noopener noreferrer">official SDK repository</a>.
They establish the relevant product pattern: embeddable editor, custom shapes/tools
and optional self-hosted multiplayer, with commercially licensed source availability.
They do not establish Asyra's license, feature parity or an exact pricing model.
Recheck current terms before making any competitive price comparison.

## P3 - Extract and prove the SDK

Depends on P2 and P0 embedding/extension decisions. Allowed scope: App public
workspace seam, `sdk/whiteboard`, dedicated clean-consumer fixtures and direct
SDK build/release declarations. Keep runtime behavior in one App/domain source.
Expose typed commands, custom schema registration, UI slots, scoped observations,
read-only mode, host storage/assets and awaited lifecycle. App consumes the same
composition; SDK bundle excludes App backend, AI and development diagnostics.

Cases: C6, C7, C9, C11 and local product preservation. Test React hydration and
Strict Mode, JavaScript mount, two boards, host CSS/focus/CSP, unknown extensions,
packed declaration inference, lazy UI imports and uninstall/remount behavior.
Use independent installed archives rather than workspace aliases for acceptance.
Exit: developer beta installed in two representative host fixtures with explicit
support limits. Do not freeze API merely because an export compiles.

## P5 - Qualify commercial release

Depends on P3/P4, customer validation and approved commercial terms. Allowed
implementation scope is fixed from pilot findings; no unrestricted polish stage.

Run C1-C12 on one exact source. Publish a support/browser matrix, extension and
migration guide, storage/collaboration examples, error diagnostics and measured
performance/bundle reports. Inventory all bundled assets and licenses. Establish
security reporting, versioning, support ownership and upgrade/deprecation policy.

Exercise 100, 1,000 and 10,000-element mixed boards as proposed workload tiers,
plus high-degree bindings, long strokes and large images. They are test inputs,
not supported-limit claims. Set numeric p95 latency, memory and bundle budgets
from P1/P2 measurements before optimization and preserve them as formal gates.
Require zero unrelated binding rebuilds on camera motion and unrelated field
edits, and bounded affected-target work with correct invalidation. Run guarded
7076/release gates only where the changed shared owners require them, at completed
milestones after focused proofs. Do not claim a universal FPS or user-count limit.

Exit: packed consumer tests, applicable lint/typecheck/build, visual/device checks,
resource gates and Design preservation pass; terms and support are reviewed.
Publication still requires explicit user authorization. No release date is
promised before P0 risks and pilot scope are resolved.

## Collaboration extraction prerequisite

The App milestone uses Design-equivalent ordered publications, approved by Asa
on 2026-11-30. Ordinary local Undo can overwrite later remote field edits.
Evaluate selective Undo and general CRDT conflict merging separately before
making stronger SDK guarantees; transport reuse alone does not supply either.

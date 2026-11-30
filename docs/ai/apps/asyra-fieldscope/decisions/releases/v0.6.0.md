# Unreleased decisions

## 2026-09-11 - Water and crop population plan closeout

Context: PR #174 merged on 2026-09-11 as `59c8c1d36ffb4cc95683616d931ca4407607ed8c`. Its final head `5918a2526ef2943170d581781450fe3f41797635` passed all five CI jobs. Local validation passed 172 unit tests and the build; the completed visual review passed 31 browser cases and the expanded bilingual layout checks.

Decision: accept the implementation as DONE and archive the [plan](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/plan.md) and its [Inspector flow](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/inspector-flow.md). This supersedes the plan's interim status that PR validation remained outstanding; historical execution notes are retained unchanged apart from relocated links.

Consequences: water/crop geometry, natural cultivar variation, performance ownership, immediate editing/history, camera gestures and bilingual presentation are maintained through the current app specifications and formal tests. No active implementation task remains in this plan. Robot behavior, harvesting physics and load/clearance validation were not delivered by this plan.

Release boundary: documentation closeout only. FieldScope remains private at version 0.1.0. No Changeset, version bump, tag, package publication or deployment is created or required.

## 2026-09-11 - Backfill earlier FieldScope closeout records

Context: the user requested closing earlier completed FieldScope work that lacked records. Repository and merged-PR history identify PR #170 (initial workspace) and PR #174 (subsequent crop/workbench work). The initial 0.1.0 decision existed, but its completed-plan record was missing.

Decision: add the [retrospective baseline closeout](/docs/ai/apps/asyra-fieldscope/plans/completed/greenhouse-workspace/plan.md), recording the actual merge time and the historical validation evidence. Retain the original baseline decision unchanged. Add explicit links to the completed PR #174 stages in [the plan index](/docs/ai/apps/asyra-fieldscope/PLANS.md); those stages remain part of the existing archived plan rather than being presented as newly invented plans.

Consequences: both merged implementation batches and their completed follow-up stages are discoverable. The earlier statement that baseline documentation was backfilled remains true; this entry supplies the missing closeout record. No implementation, deployment, version change or release action is introduced.

## 2026-09-12 - Close documentation and CI follow-up

Context: the user requested closeout for the current stage and every earlier
FieldScope stage. PR #170 and all completed PR #174 follow-ups already have
archived records and index entries. PR #190 remains open, and its implementation
head `333b1fba9b816b061a671c8ebc6c6e62788fe34f` passed all five CI checks.

Decision: accept the [documentation and CI follow-up](/docs/ai/apps/asyra-fieldscope/plans/completed/documentation-and-ci/plan.md)
as DONE and add it to the completed index. Preserve earlier records without
inventing separate implementation plans for their already completed sub-stages.

Consequences: no active FieldScope plan remains through this stage. The existing
PR still requires review and merge; archived status does not claim main contains
these changes. Closeout adds documentation only and creates no Changeset, version,
tag, publication or deployment.

## 2026-09-12 - Separate historical stages before harvest robotics

Context: the user requested several completed plans matching the earlier app
development stages before starting robotics in a new worktree.

Decision: expose separate retrospective crop realism, responsive workbench and
navigation/localization records in [Plans](/docs/ai/apps/asyra-fieldscope/PLANS.md), each
linked to its original completed PR #174 parent. The baseline and documentation/CI
closeouts already merged through PR #190 remain unchanged.

Consequences: stage discovery is explicit without claiming new implementation,
independent historical test totals or physical robot capabilities. A separate
active harvest-robot plan owns future work. No release action is part of closeout.

## 2026-09-12 - Start harvest robotics with explicit feasibility boundaries

Decision: start the [harvest robot plan](/docs/ai/apps/asyra-fieldscope/plans/harvest-robot/plan.md)
with deterministic necessary-condition screens and primary-source hardware
research. Prefer an onboard latched crate for the first prototype; treat prepared
lanes and manual end exchange as provisional assumptions pending site input.
Include a dry charging station and conservative loaded-return energy admission.

Evidence: M1 passes 57 new cases and all 229 app unit tests, typecheck, lint,
naming and 17 filtered build tasks. These are local results; PR checks are a
separate gate. The app UI and scene are unchanged by this milestone.

Consequences: M1 does not prove a physical robot fits, avoids damage or operates
safely. Unknown soil, observations and access remain explicit. M2-M6 stay active
planned work; there is no robot mesh, live mission runtime or hardware connection
yet. New software code carries an empty Changeset independently of historical
closeout; no versions, deployment or manufacturing action are introduced.

## 2026-09-12 - Close M1 before authorized integration

Context: the user authorized rebasing PR #191 onto current main, pushing, merging
only after all current-head checks pass, then creating a fresh worktree for M2.
They explicitly requested M1 closeout before pushing and monitoring.

Decision: archive the [completed M1 stage](/docs/ai/apps/asyra-fieldscope/plans/completed/harvest-feasibility/plan.md)
and retain M2-M6 in the active parent plan. The original head passed CI; the
rebased implementation passed 229 app tests and typecheck. The new pushed head
must independently pass CI before merge.

Consequences: stage acceptance does not claim the new CI has passed or that the
PR has merged. No new release record, version, tag, publication or deployment is
created by closeout. M2 implementation starts in its own post-merge worktree.

## 2026-09-12 - Compose the M2 robot workspace

Context: PR #191 was rebased, closed out, pushed, passed all eight current-head
checks and merged with explicit user authorization. M2 began in a new worktree
from merge commit `e9bf5fa43`.

Decision: use a separate Core settings entity and exclusive one-shot Feature for
robot/mission edits; admit complete design assessments before canonical mutation.
History refreshes the same read projections. Keep dimensioned robot topology
separate from farm/cultivar geometry and project it through the registered layer.
Dock position is an authored transform. Blender reviews the exact exported domain
geometry. No alternate pretty asset, hidden safety permission or fake Start control.

Evidence: 246 unit cases and 23 browser regression cases passed, including canonical
history, concurrent patches, arithmetic rejection, model extents, work counts and
bilingual responsive layout. Typecheck/lint/naming and 17 build tasks passed.
Close-up evidence covers the robot, open crate, retained latches and charging station.

Consequences: M2 is a design workspace; M3 owns patrol/harvest/charging simulation
and detached/boxed fruit. Field measurements, actual components, soil capacity,
full swept clearance and independent machine protection remain unverified.
There is no physical control, release/version change, automatic deployment or
new dependency. M2 PR merge still requires its own user authorization.

## 2026-12-01 - Accept manual greenhouse operation with an obstructed approach

The owner accepted the simulator holding its last safe pose at the default planted tomato with the reviewed tools installed. The greenhouse browser cases verify the refusal and attached fruit. A separate rig fixture verifies a supported cut, transfer and release with the gripper still mounted. The full planted-fruit harvest and local avoidance remain open. See the [stage closeout](../../plans/completed/greenhouse-manual-operation/plan.md) for the accepted commit, CI run and Flow Inspector evidence.

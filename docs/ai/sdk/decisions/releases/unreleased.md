# Unreleased decisions

## 2026-12-01 - Free Whiteboard v0.1.0 qualification

Context: the App, SDK extraction, physical shortcuts and quiet save feedback are
integrated on main. Asa requested completion of the free version.

Decision: qualify the combined source against the existing App and five-role SDK
contracts. Preserve version 0.1.0, MIT, desktop Chrome support and Design-equivalent
ordered synchronization. Registry publication and website updates are deferred.

Consequences: the complete App and installed-consumer gates pass. Plan archival
records the engineering outcome separately from publication and commercial work.

## 2026-12-01 - Whiteboard SDK v0.1.0 plan completed

Context: the SDK extraction merged in PR #387; PR #391 completed combined
free-version qualification and the separate App closeout. Reviewed source:
`466f778f2e989b0ad764caa5f249668770404d42`.

Decision: archive [the SDK extraction plan](/docs/ai/sdk/plans/completed/whiteboard-sdk-plan.md).
The unchanged current contract remains at
[Whiteboard SDK v0.1.0](/docs/ai/sdk/whiteboard.md).

Consequences: all five public developer workflows pass from installed archives;
version 0.1.0 and MIT remain unchanged. Registry publication and website updates
are intentionally deferred. Commercial research and additional device promises
are outside this completed engineering contract.

## 2026-12-16 - FieldScope scene handoff

Archive the [scene plan](/docs/ai/sdk/plans/completed/fieldscope/plan.md)
after review of 672cdb63e63d1432f7e537a81892af29be80f34c. FieldScope uses the same
planting, mesh and view owners as an installed consumer. The package stays
private to the workspace. This decision does not publish a registry version
or change the terms of any linked material.

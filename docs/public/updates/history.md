# Release History and Update Coverage

This page is generated from registered, committed release summaries. It is available through the same repository and website documentation entries; it does not depend on CI artifact retention.

Start with [the update guide](index.md). Identify the owner/channel and actual adopted baseline, then follow predecessor links to the requested target. Read every intervening summary and its guides in order. A version number alone does not establish coverage.

## Covered deliveries

| Summary | Owner / channel | Availability | Previous boundary | Prerequisites | Correction | Coverage |
| --- | --- | --- | --- | --- | --- | --- |
| [design-app-cli-060](releases/design-app-cli-060.md) | create-asyra-design-app / npm | verified | First verified Design App CLI entry in this history. | None declared | None | Declared path; inspect adoption and dependency state |
| [model-text-framework](releases/model-text-framework.md) | @fixture/framework / npm | modeled | First supported modeled exercise boundary; no historical published coverage. | None declared | None | Baseline unavailable: model-text-framework; Release unavailable: model-text-framework |
| [model-text-app-1](releases/model-text-app-1.md) | @fixture/text-app / npm | modeled | First supported modeled exercise boundary; no historical published coverage. | None declared | None | Baseline unavailable: model-text-app-1; Release unavailable: model-text-app-1 |
| [model-text-app-2](releases/model-text-app-2.md) | @fixture/text-app / npm | modeled | [model-text-app-1](releases/model-text-app-1.md) | [model-text-framework](releases/model-text-framework.md) | None | Baseline unavailable: model-text-app-1; Release unavailable: model-text-app-2; Missing prerequisite target: @fixture/framework; Unsupported baseline (missing) for npm:@fixture/framework; Release unavailable: model-text-framework |
| [model-text-app-3](releases/model-text-app-3.md) | @fixture/text-app / npm | modeled | [model-text-app-2](releases/model-text-app-2.md) | [model-text-framework](releases/model-text-framework.md) | None | Baseline unavailable: model-text-app-2; Release unavailable: model-text-app-3; Missing prerequisite target: @fixture/framework; Unsupported baseline (missing) for npm:@fixture/framework; Release unavailable: model-text-framework |

## Gaps and partial adoption

- Stop if a predecessor or guide is missing, the baseline is outside the stated boundary, the target is unavailable, or a prerequisite does not match the selected dependency. Do not infer missing releases from adjacent version numbers.
- Inspect installed packages, actual definitions and Features, stored document schemas and the adoption note separately. Without a note, inspect the App and sample data before deciding what is already adopted.
- Keep the exact adopted guide revision in that note. A later correction must be read and checked even when its original release is already adopted; resolving a correction does not mark it adopted.
- For each prerequisite owner/channel, identify its own adopted baseline, selected target and deferred changes, then follow its entire predecessor chain and nested prerequisites. A matching installed or target version is not adoption evidence. Report missing or incompatible baselines, unavailable intermediate releases and unresolved targets before integrating.
- Revisit earlier summaries for retained or deferred changes even when packages are already at the target. Resolve guide corrections without dropping required conversions; retain custom fields, read/write paths, projections, Features and saved data.
- Apply required migrations in their documented order; intermediate package installation is needed only when a guide explicitly requires it. Mark each change adopted, already satisfied, retained, deferred or inapplicable with a reason, and preserve that note for the next update.

## Canonical sources

- [Release guidance rule](../../ai/framework/rules/release-update-guidance.md)
- [App-owned migration](../build/persistence-migration.md)

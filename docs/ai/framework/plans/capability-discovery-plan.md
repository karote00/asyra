# Capability discovery from a product task

Framework and Asyra Skill maintainers own this development plan.

## Evidence and success criteria

The [Roads audit](../../audit/2026-12-18-asyra-roads.md) found six of twelve
sampled API names in public prose, eleven in the generated inventory and no
nested shortcut registration path. Agents could name the right package yet
still duplicate input handling, split a drag into multiple undo steps or
replay a stale event. The aim is to find a supported route from the user's
task before writing custom infrastructure.

## Implement and verify discovery

Deliver the five changes together. The public manifest and source type checker
own the API surface. Preset owns installation and eligibility. The public guide
owns task examples and caveats. The Skill consumes those artifacts offline.
The evaluator owns the independent behavioral checks.

1. **Index public access paths.** Within the existing publication pass, resolve
   declared entry points from TypeScript source. Preserve package, version,
   import, value or type ownership and the path to callable members, including
   nested instance APIs and returned registries. Exclude private implementation
   members. Bound traversal and cycles. Exercise aliases, paths, stale installed
   declarations and an internal helper as a negative control.
2. **Ship offline lookup.** Derive a searchable reference from the checked index
   and task guide. Include them in the Skill digest and export. Require a
   capability lookup, installed declaration check and owner example before
   writing substitutes. Check both a fresh export and drift. An unsupported
   version must lead to checking the consumer's actual surface.
3. **Document tasks.** Route ordinary verbs and synonyms to imports, receiving
   objects, prerequisites, cleanup and failure modes. Cover toggling a running
   feature, grouping a drag, listening only for new contacts, shortcuts, storage
   and action discovery. Verify that documented paths exist on their named
   public entry and that public examples work with local candidate packages.
4. **Expose Preset contributions.** Extend the frozen catalog with the effects
   of each default and applicable profiles. Share profile eligibility with the
   resolver. Verify canonical order, dependency expansion, unavailable profiles,
   conflict rejection and actual input installation. Keep provider ownership,
   selected and applied results, composition closure and App policy intact.
5. **Test unprompted discovery.** Use plain task queries in both repository
   and standalone references. Add a permanent agent evaluation case with no API
   answer in the prompt. Reject a locally passing substitute using independent
   owner, event and cleanup checks. Record replay separately from fresh agent
   observations. A future independent comparison must freeze its versions,
   holdout tasks and sample budget before trials.

## Review and delivery

Review in dependency order. A failed generation, missing public path, stale
bundle, mismatched install or false-positive replay blocks the corresponding
step. Build once per candidate, derive all paths in one compiler program,
and reuse the checked artifact for packaging. No new runtime indexing,
registration hooks, history writes, model calls or background services.
A missing capability remains a documented gap. Keep the experiment and
app-specific ordering policy outside this delivery.

Run the public documentation generator, validation and source tests, Preset
build and tests, standalone Skill export and bundle tests, agent evals,
naming, lint, audit and affected local delivery gates. Review the candidate
and open a ready PR. Leave integration, release, client installation and
independently reviewed agent measurements separate.

---
name: docs-contract-sync
description: Check public documentation inputs before costly validation, including changes to package manifests and internal guides. Sync implementation changes with documented contracts.
---

# Skill: docs-contract-sync

Use for "update docs with changes", "docs drift", "implementation vs docs",
"sync contracts" and changes to public documentation inputs, even in tooling.
Respect holds on documentation edits. Report blocked updates and leave
experimental behavior out of the contract until it is ready.

## Public source preflight

Once the change set is known, compare paths against `docs/public/content-manifest.json`.
Include deletions and both sides of moves. Match page paths under `docs/public/`
and repository-relative sources, including `package.json` and internal guides.
Changes to the manifest or `docs/public/generated/source-map.json` also qualify.
Skip this preflight for unrelated paths.

Run the source map test for affected inputs as soon as the edits are in place,
before `yarn validate:routing` or expensive site checks.
Use `node --test scripts/docs/__tests__/public-source-map.test.mjs` once per
input revision where reuse is permitted. A path match alone does not require
regeneration. If the map is stale and edits are in scope,
run `yarn docs:public`, inspect the generated diff, rerun the test and verify
`yarn docs:public:check`. Keep affected site and delivery checks. Investigate
other failures at their source.

## Required Inputs

- Changed paths in scope.
- Relevant doc sets:
  - framework docs (`docs/ai/framework/*`)
  - target App entry from `docs/ai/apps/README.md`
  - SDK and tooling changes from `docs/ai/sdk/README.md` and `docs/ai/tools/README.md`

## Contract sync

Map the affected API, behavior, boundary, rule or PRD/BDD requirement to
the documents that describe it.

1. Update minimum required docs in same change.
2. Remove or rewrite stale statements that conflict with code.
3. Keep path references exact after file moves/renames.
4. Align feature docs, requirements and API surfaces. Check affected
   direct consumers and generated templates. Verify examples against their
   own manifests and source. Keep standalone commands distinct from monorepo checks.
5. Do not add future plan items unless explicitly requested.

## Validation Matrix

- No known contradictions between implementation and touched docs.
- Referenced file paths exist.
- Behavior statements match current runtime behavior.

## Required Output Format

1. `Contract Changes Detected`
2. `Docs Updated`
3. `Validation`
4. `Deferred Drift`

## Guardrails

- Do not mention deprecated/old doc trees in new docs unless explicitly required.
- Avoid vague wording; prefer concrete behavior contracts.
- Follow `docs/ai/workflows/git-commit-push-policy.md` for Git authority and gates.

## Failure Policy

If behavior is still evolving:

- mark section as pending explicitly
- avoid pretending final behavior is settled

## Citation

Asa Tsai, Asyra Framework - [CITATION.cff](../../../CITATION.cff).
Skill instructions and code examples use [MIT](../../../LICENSE).
See [CC BY 4.0 attribution](../../../docs/LICENSE.md) for the guides.

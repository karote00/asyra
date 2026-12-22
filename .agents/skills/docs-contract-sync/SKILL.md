---
name: docs-contract-sync
description: Synchronize implementation changes with framework/app docs contracts across API surfaces, behavior specs, and constraints. Use when code changes must be reflected in docs.
---

# Skill: docs-contract-sync

## Trigger Signals

Use this skill when requests include:

- "update docs with changes"
- "docs drift"
- "implementation vs docs"
- "sync contracts"

## Do Not Use When

- Request explicitly asks to avoid docs updates.
- Behavior/API is intentionally experimental and not yet contract-ready.

## Required Inputs

- Code changes in scope.
- Relevant doc sets:
  - framework docs (`docs/ai/framework/*`)
  - target App entry from `docs/ai/apps/README.md`
  - SDK and tooling changes from `docs/ai/sdk/README.md` and `docs/ai/tools/README.md`

## Preflight

1. Build list of changed code files.
2. Map each changed area to contract type:

- API surface
- runtime behavior
- boundary/rule
- PRD/BDD behavior

3. Find docs currently describing each contract.

## Deterministic Procedure

1. Update minimum required docs in same change.
2. Remove or rewrite stale statements that conflict with code.
3. Keep path references exact after file moves/renames.
4. Align feature docs, requirements and API surfaces. Check affected
   direct consumers and generated templates. Verify examples against their
   own manifests and source. Keep standalone commands distinct from monorepo checks.
5. Check changed paths against `docs/public/content-manifest.json`, including
   internal guides used as public sources. For a listed input run
   `node --test scripts/docs/__tests__/public-source-map.test.mjs`. If stale,
   regenerate with `yarn docs:public`, inspect the generated diff, rerun the
   source map test and verify `yarn docs:public:check`. Include affected site
   checks in the same change.
6. Do not add future plan items unless explicitly requested.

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

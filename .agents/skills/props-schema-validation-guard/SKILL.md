---
name: props-schema-validation-guard
description: Enforce schema-based runtime/load validation with strict runtime writes and safe load recovery. Use when requests mention invalid property values, schema typing, or load safety.
---

# Skill: props-schema-validation-guard

## Trigger Signals

Use this skill when requests include:

- "property validation"
- "invalid input accepted"
- "load fallback"
- "schema register"

## Do Not Use When

- Request is only UI formatting/placeholder updates.
- No props/property schema changes are involved.

## Required Inputs

- Target property/component definitions.
- Invalid value examples (if bugfix).
- Rules:
  - `docs/ai/framework/rules/load-validation-and-migration.md`
  - `docs/ai/framework/packages/props-manager.md`

## Preflight

1. Identify set/update/load entry points.
2. Identify current property type contracts.
3. Capture existing fallback/default behavior.

## Deterministic Procedure

1. Define/confirm type contract for each property.
2. For runtime set and update, validate before writing. Accept valid changes.
   Reject invalid values without writing, including an invalid later entry in
   a batch. A default never makes an invalid runtime write valid.
3. For load, apply valid values. Recover an invalid scalar with its schema
   default, or retain the safe initialized value if absent. Follow the package
   contract for structural errors. Do not apply scalar recovery to them.

4. Keep UI parser/formatter optional; system remains final validator.
5. Update docs when schema rules or fallback semantics change.

## Validation Matrix

- Assert rejected writes leave the previous value and batch siblings unchanged.
- Test load with and without a default, structural errors and valid siblings.
- Valid input path remains unchanged.

## Required Output Format

1. `Schema/Type Changes`
2. `Runtime Validation Changes`
3. `Load Fallback Changes`
4. `Validation`

## Guardrails

- Do not rely only on UI validation.
- Do not silently coerce invalid values without contract note.
- Follow `docs/ai/workflows/git-commit-push-policy.md` for Git authority and gates.

## Failure Policy

If a version change requires an out-of-scope migration, report the blocked
contract to the App owner. Leave the loader unchanged. Apply
`docs/ai/framework/rules/no-unrequested-compatibility.md`.

## Citation

Asa Tsai, Asyra Framework - [CITATION.cff](../../../CITATION.cff).
Skill instructions and code examples use [MIT](../../../LICENSE).
See [CC BY 4.0 attribution](../../../docs/LICENSE.md) for the guides.

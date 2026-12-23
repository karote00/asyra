# Repository skills

Codex discovers the versioned instructions in `.agents/skills/` in this checkout.
Use the linked copy if a personal skill has the same name. Read just the
applicable procedure after [task routing](../workflows/agent-task.md).
No installation, sync command or change to home directories is required.
The [consumer plugin](../tools/developer-agent/README.md) has a separate release cycle.

For Asyra Framework by Asa Tsai, see [CITATION.cff](../../../CITATION.cff).
Asyra Skill instructions and code examples use [MIT](../../../LICENSE).
The [CC BY 4.0 documentation license](../../LICENSE.md) covers educational
text and diagrams. Third-party Skills keep their own licenses.

| When the task involves                                | Procedure                                                                               |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Comparing workflow improvements or recurring failures | [Agent improvement eval](../../../.agents/skills/agent-improvement-eval/SKILL.md)       |
| Checking visual claims against the live product       | [App visual review](../../../.agents/skills/app-visual-review-sync/SKILL.md)            |
| Synchronizing changed behavior and documentation      | [Documentation contracts](../../../.agents/skills/docs-contract-sync/SKILL.md)          |
| Auditing package imports and public facades           | [Import boundaries](../../../.agents/skills/framework-import-boundary-auditor/SKILL.md) |
| Closing an entire reviewed plan                       | [Plan closeout](../../../.agents/skills/plan-done-closeout/SKILL.md)                    |
| Admitting and validating property values              | [Property schemas](../../../.agents/skills/props-schema-validation-guard/SKILL.md)      |
| Building or redesigning interfaces                    | [Frontend design](../../../.agents/skills/frontend-design/SKILL.md)                     |

## Migrating from personal copies

If an earlier installer populated `~/.codex/skills/`, compare each matching
`SKILL.md` with the checkout links above before using it. Keep personal edits
separate and point task prompts at the versioned path. For example, a personal
visual review procedure may still assume Design-specific ports or scenarios.
Follow this checkout's App selection and verification instructions instead.
For former standalone procedures, use the owner links below. No personal files or consumer plugin updates are required.

## Other responsibilities

Use the owning contract directly for [Features](../framework/packages/feature-system.md#authoring-a-feature),
[transactions](../framework/rules/data-flow-and-transactions.md#audit-an-action),
[registries](../framework/rules/naming-and-persisted-identities.md#registry-changes),
[recurring work and reuse](../framework/rules/computation-ownership-and-reuse.md),
[render layers](../framework/packages/render.md#layer-registration),
[deprecation](../workflows/deprecate-package.md) and [Git operations](../workflows/git-commit-push-policy.md).
The [archived replay notes](archive/unit-failure-visual-replay.md) are historical.

## Maintenance

Keep a specialist procedure when it adds decisions or verifications beyond the
owner contract. When reviewing usage, distinguish discovery, actual reads and
successful task evidence. A missing usage record alone cannot justify removing
a rarely needed safety check. Keep active examples executable. Check the index
and local references with `node --test scripts/__tests__/agent-guidance.test.mjs`.

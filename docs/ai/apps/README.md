# App Contexts

This folder contains app-level implementation contexts.

## Find the product owner

Start from the affected workspace or user-visible behavior. Read its local guide
when present, even from the repository root. Open the linked product entry and
follow the references for the changed behavior. Each App owns its document
structure. Cross-App work follows each affected owner.

| Workspace            | Product entry                                                  | Additional instructions                                                                             |
| -------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| asyra-bim            | [BIM](asyra-bim/README.md)                                     | Member authoring, history and persistence                                                           |
| asyra-design         | [Design](asyra-design/README.md)                               | [App guide](../../../apps/asyra-design/AGENTS.md) and [workflow](asyra-design/WORKFLOW.md)          |
| asyra-fieldscope     | [FieldScope](asyra-fieldscope/README.md)                       | [Request routing](asyra-fieldscope/REQUEST_ROUTING.md) and [workflow](asyra-fieldscope/WORKFLOW.md) |
| asyra-framework-site | [Framework site](../../../apps/asyra-framework-site/AGENTS.md) | Site-specific Next.js and screenshot rules                                                          |
| asyra-office         | [Office](../../../apps/asyra-office/AGENTS.md)                 | [Approved references and product plan](asyra-office/plans/office-rebuild-plan.md#source-authority)  |
| asyra-quake          | [Quake product](asyra-quake/PRODUCT.md)                        | [Local exercise](../../../apps/asyra-quake/README.md) uses fictional data                           |
| asyra-relief         | [Relief](../../../apps/asyra-relief/README.md)                 | Simulated response exercises only                                                                   |
| asyra-sim            | [Sim](asyra-sim/README.md)                                     | Use the workbench's own release gates                                                               |
| asyra-whiteboard     | [Whiteboard](asyra-whiteboard/README.md)                       | Check the [SDK](../sdk/README.md) for embedding changes                                             |
| starter-app          | [Starter](starter-app/README.md)                               | [App guide](../../../apps/starter-app/AGENTS.md) and the generated consumer                         |

Framework-level contracts remain in `docs/ai/framework/*`.
Project-owned development-tool contracts remain in `docs/ai/tools/*`.

## Project-wide Rules Inherited By All Apps

All apps, including future app folders under `docs/ai/apps/*`, inherit the
framework hard rules in `docs/ai/framework/rules/*`.

Before implementing a new app or an app feature/refactor, follow
[the Core App implementation guide](../../public/start/custom-composition.md#build-one-complete-data-path)
and
[App Optimization and Maintainability](../framework/rules/app-optimization-and-maintainability.md).
Plan responsibility and update boundaries from the first slice, separate views
from runtime/API orchestration, use Tailwind for web component styling, keep
TSX readable, and prove the affected work counts and behavior. Borrow concepts
from existing apps, never their entire architecture by default.

In particular, app bug fixes must follow
`docs/ai/framework/rules/bugfix-test-first.md`: before implementation, verify
whether existing formal tests detect the bug. If they do not, add or strengthen
the formal regression test/oracle first.

In particular, app code must follow
`docs/ai/framework/rules/no-patch-fixes.md`: app implementations must not add
patch UI, patch render output, patch export output, or app-specific fallback
paths to hide a framework or app pipeline defect. Fix the canonical owner step
and verify the normal product path instead.

Global decision-history rules are defined in `docs/ai/decisions/README.md`.

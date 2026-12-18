# BIM SDK review guide

The [consumer guide](../../../sdk/bim/README.md) shows how to install the
local candidate. This guide follows a host command from its public name to the
App and back to a subscriber. Review the source files below before the generated
workspace map, lockfile or build outputs.

## Review order

| Step | Read | What to check |
| --- | --- | --- |
| 1. Public surface | [Package exports](../../../sdk/bim/package.json), [native entry](../../../sdk/bim/src/index.ts), [editor options](../../../sdk/bim/src/types/editor.ts), [model types](../../../apps/asyra-bim/src/workspace/types.ts) | Commands, query results, units and optional host services. The App owns the modeling contract. |
| 2. App boundary | [Embedding entry](../../../apps/asyra-bim/src/workspace/embedded.ts), [view access](../../../apps/asyra-bim/src/common-apis/view.ts), [observations](../../../apps/asyra-bim/src/workspace/observations.ts) | Commands use App actions. Authored reads use the model source. Live fields subscribe to existing UI Context keys. |
| 3. Workspace lifetime | [Mount validation](../../../sdk/bim/src/runtime/options.ts), [editor](../../../sdk/bim/src/runtime/editor.ts), [subscriptions](../../../sdk/bim/src/runtime/subscriptions.ts) | One editor per target. Replacement retires the previous session and reattaches only live listeners. Destroy releases the host, shortcuts and session. |
| 4. Presentation | [Controls](../../../apps/asyra-bim/src/workspace/presentation.ts), [layout](../../../apps/asyra-bim/src/workspace/presentation.css), [custom element](../../../sdk/bim/src/ui/element.ts) | The embedding host owns theme, panel visibility and native element lifetime. The original App still provides the viewport and tools. |
| 5. React | [Workspace](../../../sdk/bim/src/react/workspace.ts), [context and hooks](../../../sdk/bim/src/react/scope.ts) | The custom element manages browser startup. React observes the requested field and handles session transitions. |
| 6. Package construction | [App Definition](../../../sdk/bim/app.definition.mjs), [workspace import](../../../sdk/bim/build-inputs/workspace.ts), [build](../../../sdk/bim/build.mjs) | The shared SDK builder emits method bindings, declarations, assets and a scoped workspace. The installed package needs no monorepo source paths. |
| 7. Installed behavior | [Runner](../../../fixtures/bim/__tests__/consumer.test.mjs), [install fixture](../../../fixtures/bim/host/packed.mjs), [host](../../../fixtures/bim/host/host.tsx), [scenarios](../../../fixtures/bim/scenarios/) | Verify the tarball in a separate Vite host. Each scenario covers one interaction or integration boundary. |

## What changes in the App

[Studio](../../../apps/asyra-bim/src/ui/studio.ts) accepts optional services for
storage, document replacement and theme. Focus and hit testing use the owning
document or shadow root. [Runtime](../../../apps/asyra-bim/src/init/runtime.ts)
publishes the committed revision and allows a temporary session. The standalone
App retains its own storage key. [Document storage](../../../apps/asyra-bim/src/persistence/document.ts)
keeps serialization available when local writes are disabled.

For a concrete trace, follow the [drag scenario](../../../fixtures/bim/scenarios/drag.mjs).
During movement, `read('x')` tracks the inspector. `getMember(id)` and
`read('revision')` reflect the last commit. Release commits once and Undo restores
the starting position. The [command scenario](../../../fixtures/bim/scenarios/commands.mjs)
checks that changing X twice produces both commits without notifying Y again.

## Focused verification

From the repository root, run `yarn build:sdk:bim`, then
`yarn test:e2e:sdk:bim`. Use Chrome with WebGPU. The consumer check installs a
fresh archive, typechecks the host, exercises server rendering and mounts in
development and production. The [isolation case](../../../fixtures/bim/scenarios/isolation.mjs)
changes React props while a file is being replaced. The [landmark case](../../../fixtures/bim/scenarios/landmarks.mjs)
loads both full demos and verifies the compact tree on a wide page.

For a clean installation, run
`node fixtures/bim/standalone/verify.mjs <path-to-tarball>` at the repository
root. This opt-in check uses npm to install the archive and host dependencies
in two fresh directories. It checks local module resolution, builds the
[JavaScript host](../../../fixtures/bim/standalone/js/main.js) and
[custom React editor](../../../fixtures/bim/standalone/react/main.tsx),
then exercises both production builds in Chrome. It requires registry access.

The host supplies a sized HTML container. The App owns the WebGPU canvas.
The candidate covers the BIM editor's existing tools. It does not expose a
borrowed canvas, a custom geometry registration API or a publication workflow.

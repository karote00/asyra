# SDK documentation

Start here when changing how an external application embeds an editor, supplies
its own controls, or installs an extension. The [embedding plan](plans/canvas-embedding-plan.md)
owns those contracts. The [SDK overview](../../../sdk/README.md) lists the
available packages and links to their consumer guides.

For the local [BIM SDK](../../../sdk/bim/README.md), follow the
[BIM review guide](bim.md) from the public contracts through App commands,
UI Context, session lifetime, React and installed consumer checks.

The private FieldScope workspace exposes TypeScript sources. The consuming
App resolves the declared source entry points directly. Its SDK build checks
types and has no output archive. Root test and typecheck commands come from
the workspace manifest. Browser consumers and release commands require their
own explicit declarations.

## Where a change belongs

Follow the [SDK directory guide](../../../sdk/README.md#find-the-implementation)
for handwritten modules. Keep public package entry files in `src/` and group
internal files by responsibility. Add a folder only when the SDK owns that
responsibility. Keep implementation-specific helper types beside their caller.

Keep SDK plans and their flow documents together under `plans/`. Keep install
instructions and runnable usage examples beside the package developers install.
For the transaction, rendering, and persistence primitives used by an SDK, follow
the [framework contracts](../framework/README.md). For the editing commands and
property controls that Design exposes, follow the [Design app contracts](../apps/asyra-design/README.md).

For inspector customization, see [how to insert a control between X and Y](../../../sdk/design/README.md#insert-a-control-between-x-and-y) and the [row composition contract](plans/canvas-embedding-plan.md#compose-inspector-row-items).

## History and keyboard ownership

Design and Whiteboard accept an optional Factory at mount. The injected
instance owns the actual journal. The workspace binds its event bus before
Core construction. Omitting the option creates one independent owner per
editor. Sharing is permitted and can redirect replay or retire a sibling's
history. Document that risk in both package guides. Shortcut handlers, overrides, exclusions and observers
belong to the editor and persist across workspace generations. Verify these
contracts with `fixtures/canvas/__tests__/mixed-workspaces.test.mjs` after
building both SDKs and the Framework packages.

## UI ownership and debugging

The [app row registry](../../../apps/asyra-design/src/properties/inspector-registry.ts)
defines each composable row's ID, placement, label and ordered native fields.
The SDK build ships its JavaScript and literal declarations. The app reads the same
registry for native controls. The SDK creates per-editor templates from the rows
and marks each mounted group at its actual host. UI outside these templates is
marked at its rendering component. See the [DOM inspection guide](../../../sdk/design/UI.md)
for names and examples. Update the packed React and JS relocation cases when
changing this contract.

## Verification

The [Canvas SDK flow](plans/canvas/canvas.flow.json) connects the embedding
plan to the [packed-consumer check](../../../fixtures/canvas/verify.mjs).
From the repository root, run `node fixtures/canvas/verify.mjs` to build the
packages, exercise independent installations, and record the result in the flow.

## Prepare a Design release candidate

The [Design release notes](../../../sdk/design/RELEASE_NOTES.md), quickstart, feature
catalog, UI guide and license travel in the Design archive. Update the notes when
the candidate changes what a host installs, configures or observes.

1. Build and run the packed-consumer check above on the candidate revision.
   The [first-install fixture](../../../fixtures/canvas/__tests__/first-install.mjs)
   serves the two real archives from a temporary local registry. Its React app
   installs only Design by name, draws a rectangle and restores it after reload
   in development and production. The other packed consumers exercise plain
   JavaScript, custom UI and the public declarations.
2. Set each target version in the [Design release group](../../../release-configs/sdk/design.json).
   The Design 0.2.0 group publishes only Design and requires the published
   Canvas 0.1.0. Each SDK group selects its own versions and prerequisites.
3. Preview against the intended registry. The command builds the group,
   stages the target package versions, and replaces workspace dependencies
   with exact versions in the tarballs. Build-only dependencies stay out of
   the archives. The working manifests keep their development ranges before,
   during and after publication. The plan lists pending and verified versions,
   checks prerequisites, and prints the directory containing the archives and
   their SHA-512 receipt. It makes no registry writes.
4. Apply the [AI cold-start DX acceptance](cold-start-dx.md) to the candidate Canvas and Design archives. Record first submissions, human hints, browser results and independent recovery for all three product tasks.
5. After authorization, publish the same group to the same registry. Each
   successful write is verified against the registry. If a later package
   fails, rerun the command from the same revision and working tree. It reuses
   the retained archives and skips versions with matching integrity. An
   existing version with different bytes stops the group before any writes.
   The default registry is public npm and the access level is public.
   Stable versions receive the `latest` tag and prereleases receive `next`.

```sh
# Use the URL of your test registry for both commands.
yarn release:sdk design --plan --registry "$REGISTRY_URL"
yarn release:sdk design --publish --registry "$REGISTRY_URL"
```

Run `node fixtures/canvas/release/verify.mjs` for a self-contained registry
trial. It starts a loopback registry, interrupts the first Design publish,
retries, publishes Simulation independently and installs Design by name in a
fresh React project. The browser draws a rectangle and verifies its identity
and geometry after reload. Set `PLAYWRIGHT_CHANNEL=chrome` to use installed
Chrome. Set `SDK_HOST_NPM_CACHE` to a populated npm cache to install the
React and Vite host toolchain offline. The SDK installation uses the fresh
trial cache. The command prints the product directory and archive paths.

## Feature availability

[Read-only access after entitlement expiry](entitlement-read-only.md) describes how the host supplies feature availability and how installed extension
controls preserve readable values while editing is unavailable.

## Whiteboard SDK v0.1.0

[Whiteboard SDK](../../../sdk/whiteboard/README.md) embeds the shared Whiteboard
App workspace. Its [current contract](whiteboard.md),
[separate extraction plan](plans/completed/whiteboard-sdk-plan.md) and
[architecture flow](plans/whiteboard/whiteboard.flow.json) own host lifecycle,
typed extensions, adapters, packaging and five-role developer verification.
The App retains its own product plan and canonical editing owners.

Build with `yarn turbo run build:whiteboard --filter=@asyra/whiteboard --concurrency=1`. Run
`PLAYWRIGHT_CHANNEL=chrome yarn workspace @asyra/whiteboard test:e2e:consumer` for clean
archive installations, JavaScript/React dev and production, SSR/declarations,
provider failures and the five role journeys. The
[fixture guide](../../../fixtures/whiteboard/README.md) records the test boundary.
The [release group](../../../release-configs/sdk/whiteboard.json) selects only
Whiteboard at 0.1.0 with no prerequisite SDK packages. Registry publication is a
separate authorized operation; this implementation does not publish anything.

## Shared extension ownership

Both container facades compile the same command, presentation and node-view
sources in `sdk/sdk-components/src/shared`. The workspace provides the active Input System,
schema, geometry and edit commands. Installation is scoped to an editor.
Document replacement reattaches the view without creating a second command
registry. Verify the guide examples and lifecycle via the
[shared consumer tests](../../../fixtures/canvas/__tests__/customization.test.mjs).

## Delivering an App

Follow the [App delivery plan](plans/app-delivery/README.md) when adding a product.
Start with the App workspace. The standalone shell and the SDK use that same
workspace. Keep public editing policies in the App and use Framework or Preset
owners for reusable behavior. No editor depends on a CLI project at runtime.

- Source projects use the product's release config and CLI package metadata.
  Run `node scripts/release-template.js --prod=asyra-whiteboard` or substitute
  `asyra-design`. Check the result with the same command and `--check`. Edit the
  shared CLI in `scripts/create-editor-app.mjs`. Regenerate both products after
  a shared change. The editable project consumes versioned packages and excludes
  local state. Only the App workspace export belongs in the source project.
- Put the App Definition in the product SDK's `app.definition.mjs`. Resolve
  the App's `./workspace` export. Supply runtime identity, entry, type inputs,
  validation hooks and explicit public commands, queries and subscriptions.
  Reserve handwritten names in `api.custom` to reject conflicts with generated methods.
  The selection method and optional key drive the adapter's subscription.
  The Design and Whiteboard definitions are working examples.
- `scripts/sdk-editor-package.mjs` projects handwritten sources into a fresh
  temporary build. `scripts/sdk-generate.mjs` writes only its reserved
  `src/generated/api.ts`. Handwritten modules in `runtime/` and `react/` import `../generated/api.js`.
  The workspace type check supplies the exact App files used for Tailwind
  discovery. Keep editor styles in those modules or register explicit inline
  utilities in the stylesheet. Check the copied workspace host before loader
  minification. Only the staged files may be rewritten.
  A pre-existing generated directory fails the build. Never edit dist or
  commit generated bindings. Successful compilation and product checks
  replace dist, including dist/generated. New App methods stay private until
  listed. A deleted or renamed method must also leave the definition.
- Implement mount, teardown, permissions, reset, persistence and subscription
  renewal in the product. Generated methods resolve the current session on
  every call. The shared native definitions live in @asyra/sdk-components.
  Each editor package stages the compiled shared modules under `dist/shared/` for local imports.
  Whiteboard bundles its canvas binding. Design also accepts borrowed surfaces.
- Create one `createReactAdapter` per product. Provide the host lifecycle,
  generated selection observer and optional lifetime signal. Translate node
  schemas into product options and connect the product mount callback.
  The factory supplies the provider, controls, selection hook and scoped JSX.
  Keep React dependencies on the React entry. Other adapters can consume
  the native definitions independently.

Run `yarn test:editor-delivery` for packed CLI generation, local package
installation, type checks and production previews in Chrome. This exercises the current
Framework without publishing. For an SDK change build the affected product,
then run `node scripts/sdk-api-diff.mjs BASELINE_SDK CANDIDATE_SDK` on two
built package directories. Exit code 1 requires review of changed exports or
reachable declaration files. This compares declaration text after parsing.
It cannot establish semantic compatibility. Run installed browser tests too.
For shared changes verify both SDKs and mixed editors on the same page.

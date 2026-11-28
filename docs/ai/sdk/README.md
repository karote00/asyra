# SDK documentation

Start here when changing how an external application embeds an editor, supplies
its own controls, or installs an extension. The [embedding plan](plans/canvas-embedding-plan.md)
owns those contracts across the four SDK packages.

| Package                                         | Consumer contract                                                                                                                                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Canvas](../../../sdk/canvas/README.md)         | Bind a caller-owned canvas and manage the session lifetime.                                                                                                                                 |
| [Design](../../../sdk/design/README.md)         | Mount a ready editor with React or JavaScript, edit a document, and supply custom UI. See the [feature catalog](../../../sdk/design/FEATURES.md) for operation and availability boundaries. |
| [Simulation](../../../sdk/simulation/README.md) | Attach a playback session and present its sampled frames.                                                                                                                                   |

## Where a change belongs

Keep SDK plans and their flow documents together under `plans/`. Keep install
instructions and runnable usage examples beside the package developers install.
For the transaction, rendering, and persistence primitives used by an SDK, follow
the [framework contracts](../framework/README.md). For the editing commands and
property controls that Design exposes, follow the [Design app contracts](../apps/asyra-design/README.md).

For inspector customization, see [how to insert a control between X and Y](../../../sdk/design/README.md#insert-a-control-between-x-and-y) and the [row composition contract](plans/canvas-embedding-plan.md#compose-inspector-row-items).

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
2. Retain the tested revision, both package versions, tarballs and their
   SHA-512 integrities together. From the repository root after the build,
   run the commands below. Inspect the JSON file lists before distribution.
3. Before a registry trial, choose the registry, access level and dist-tag
   explicitly. The repository Changesets default is public. A preview dist-tag
   describes a version and does not restrict who can download it. For a private
   trial, use a registry and package access policy that enforce that restriction
   for both packages.
4. The framework publisher's package list excludes the SDKs. For a separately
   authorized SDK publication, make the matching Canvas version available first,
   then Design. In a clean host using that registry, install Design at the exact
   candidate version. Check the resolved Canvas version and both lockfile
   integrities against the retained archives. Repeat the quickstart and the
   JavaScript UI smoke test before announcing that version.

```sh
mkdir -p tmp/design-release
npm pack ./sdk/canvas --ignore-scripts --pack-destination tmp/design-release --json > tmp/design-release/canvas.json
npm pack ./sdk/design --ignore-scripts --pack-destination tmp/design-release --json > tmp/design-release/design.json
git rev-parse HEAD > tmp/design-release/revision.txt
```

## Feature availability

[Read-only access after entitlement expiry](entitlement-read-only.md) describes how the host supplies feature availability and how installed extension
controls preserve readable values while editing is unavailable.
